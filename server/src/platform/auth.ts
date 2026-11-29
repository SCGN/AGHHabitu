import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { createRemoteJWKSet, decodeJwt, errors as joseErrors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { APP_TOKEN_ISSUER, appTokenClaimsSchema, type AppTokenClaims } from './contracts/auth';
import { ForbiddenError, UnauthorizedError } from './errors';

export interface AppUserSnapshot {
  id: string;
  email: string;
  fullName?: string;
}

/** Proyección local del usuario: mantiene las FK internas de la app sin tocar la base del host. */
export interface AppUserProjection {
  upsert(user: AppUserSnapshot): Promise<void>;
}

/**
 * Evita un UPSERT por cada petición: la proyección solo se escribe si el usuario no se ha visto recientemente
 * o si sus datos han cambiado. La escritura fallida no se cachea (se reintenta en la petición siguiente).
 */
export function cachedProjection(inner: AppUserProjection, ttlMs = 10 * 60 * 1000, now: () => number = Date.now): AppUserProjection {
  const seen = new Map<string, { signature: string; at: number }>();
  return {
    async upsert(user) {
      const signature = `${user.email}|${user.fullName ?? ''}`;
      const previous = seen.get(user.id);
      if (previous && previous.signature === signature && now() - previous.at < ttlMs) return;
      await inner.upsert(user);
      seen.set(user.id, { signature, at: now() });
    },
  };
}

/** Claves del host desde su JWKS (`jose` las cachea y las refresca cuando aparece un `kid` nuevo tras una rotación). */
export const remoteJwks = (jwksUrl: string, headers?: Record<string, string>): JWTVerifyGetKey =>
  createRemoteJWKSet(new URL(jwksUrl), headers ? { headers } : undefined);

function verificationError(error: unknown): UnauthorizedError {
  if (error instanceof joseErrors.JWTExpired) return new UnauthorizedError('El token de acceso ha expirado', 'TOKEN_EXPIRED');
  if (error instanceof joseErrors.JWTClaimValidationFailed && error.claim === 'aud') {
    return new UnauthorizedError('Token no emitido para esta aplicación', 'TOKEN_WRONG_AUDIENCE');
  }
  return new UnauthorizedError('Token JWT inválido o malformado', 'TOKEN_INVALID');
}

/** Mismas claims con un emisor propio (identidad de esta aplicación): el contrato con el host no cambia. */
const anyIssuerClaimsSchema = appTokenClaimsSchema.extend({ iss: z.string().min(1) });

/** Verifica firma (solo RS256), emisor y audiencia con las claves públicas del host, sin consultar ninguna base de datos. */
export async function verifyAppToken(token: string, keys: JWTVerifyGetKey, appKey: string, issuer: string = APP_TOKEN_ISSUER): Promise<AppTokenClaims> {
  let payload: unknown;
  try {
    ({ payload } = await jwtVerify(token, keys, { algorithms: ['RS256'], issuer, audience: appKey }));
  } catch (error) {
    throw verificationError(error);
  }
  const parsed = (issuer === APP_TOKEN_ISSUER ? appTokenClaimsSchema : anyIssuerClaimsSchema).safeParse(payload);
  if (!parsed.success) throw new UnauthorizedError('Token JWT con claims incompletos', 'TOKEN_INVALID');
  return parsed.data as AppTokenClaims;
}

export interface AuthenticateOptions {
  appKey: string;
  keys: JWTVerifyGetKey;
  projection?: AppUserProjection;
}

/** Emisor declarado por el token, sin verificarlo: solo sirve para elegir con qué claves se verifica después. */
export function claimedIssuer(token: string): string | undefined {
  try {
    const { iss } = decodeJwt(token);
    return typeof iss === 'string' && iss ? iss : undefined;
  } catch {
    return undefined;
  }
}

export function bearerToken(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  return header?.startsWith('Bearer ') ? header.substring(7) : undefined;
}

export function createAuthenticate(options: AuthenticateOptions) {
  return async function authenticate(request: FastifyRequest): Promise<void> {
    const token = bearerToken(request);
    if (!token) {
      throw new UnauthorizedError('Se requiere un token de autenticación en el header Authorization: Bearer <token>');
    }

    const claims = await verifyAppToken(token, options.keys, options.appKey);
    if (options.projection) {
      await options.projection.upsert({ id: claims.sub, email: claims.email, fullName: claims.name });
    }

    request.auth = claims;
    request.user = { id: claims.sub, email: claims.email };
  };
}

/**
 * La pertenencia viaja como claim firmado: el slug de la URL debe coincidir con el claim; si no, 403.
 * Expone `organization` y `membership` con los nombres de campo del código portado.
 */
export function createRequireOrg() {
  return async function requireOrg(request: FastifyRequest): Promise<void> {
    if (!request.auth) {
      throw new UnauthorizedError('Se requiere autenticación previa para verificar la membresía');
    }
    const { orgSlug } = (request.params ?? {}) as { orgSlug?: string };
    if (!orgSlug) {
      throw new ForbiddenError('Falta especificar el slug de la organización en los parámetros de la ruta');
    }
    const { org, orgSlug: claimSlug, role } = request.auth;
    if (!org || !claimSlug || !role) {
      throw new ForbiddenError('El token no está asociado a ninguna organización', 'NO_ORGANIZATION');
    }
    if (orgSlug !== claimSlug) {
      throw new ForbiddenError('No tienes permisos de acceso para esta organización');
    }
    request.organization = { Id: org, Slug: claimSlug };
    request.membership = { OrgId: org, UserId: request.auth.sub, Role: role };
  };
}
