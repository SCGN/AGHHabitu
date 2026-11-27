import { createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { createLocalJWKSet, type JWTVerifyGetKey } from 'jose';
import type { AccessLevel, ActivityInput, HandoffRedeemResponse, EventEnvelope, NotificationInput } from '../platform/contracts';
import { errorHandler } from '../platform/error-handler';
import { UnauthorizedError } from '../platform/errors';
import { HOST_APP_ID, canonicalPath, readV2Headers, signedHeadersV2, verifyV2 } from '../platform/signature-v2';

/**
 * Host GradualHQ simulado para probar la app de forma aislada, hablando el mismo protocolo HTTP que el real:
 * tokens RS256 verificables por JWKS, canal interno firmado v2, bus de eventos y relay hacia otras apps.
 */
export const TEST_APP_SECRET = 'secreto-propio-de-la-app-de-pruebas-0123456789';
const KEY_VERSION = 1;

export function makeKeyPair() {
  return generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

const KID = 'clave-de-pruebas';

/** JWKS local con la clave pública de pruebas (lo que en producción sirve el host en /.well-known/jwks.json). */
export function testJwks(publicKey: string): JWTVerifyGetKey {
  const { n, e } = createPublicKey(publicKey).export({ format: 'jwk' });
  return createLocalJWKSet({ keys: [{ kty: 'RSA', n, e, kid: KID, alg: 'RS256', use: 'sig' }] });
}

export interface TestIdentity {
  userId: string;
  email: string;
  name?: string;
  orgId: string;
  orgSlug: string;
  role: string;
  caps?: string[];
}

const base64url = (value: object | Buffer) => (Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value))).toString('base64url');

/** JWT RS256 firmado como lo haría el host (síncrono y sin dependencias, para usarlo al construir cabeceras). */
export function signJwt(privateKey: string, claims: Record<string, unknown>, header: Record<string, unknown> = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${base64url({ alg: 'RS256', typ: 'JWT', kid: KID, ...header })}.${base64url({ iss: 'gradualhq', iat: now, exp: now + 900, ...claims })}`;
  return `${unsigned}.${sign('RSA-SHA256', Buffer.from(unsigned), createPrivateKey(privateKey)).toString('base64url')}`;
}

export function signTestToken(privateKey: string, appKey: string, who: TestIdentity, expiresInSeconds?: number): string {
  const now = Math.floor(Date.now() / 1000);
  return signJwt(privateKey, {
    sub: who.userId,
    email: who.email,
    name: who.name ?? who.email.split('@')[0],
    org: who.orgId,
    orgSlug: who.orgSlug,
    role: who.role,
    ...(who.caps ? { caps: who.caps } : {}),
    aud: appKey,
    ...(expiresInSeconds === undefined ? {} : { exp: now + expiresInSeconds }),
  });
}

/** Cabeceras con las que el host firma lo que envía a la app (eventos y llamadas reenviadas). */
export function hostSignedHeaders(path: string, body: string, secret = TEST_APP_SECRET): Record<string, string> {
  return {
    'content-type': 'application/json',
    ...signedHeadersV2(secret, { appId: HOST_APP_ID, keyVersion: KEY_VERSION, method: 'POST', path: canonicalPath(path), body }),
  };
}

/** Llamada firmada del host a una ruta interna de la app (p. ej. reenviada por el relay desde otra app). */
export function postFromHost(target: FastifyInstance, path: string, payload: unknown) {
  const body = JSON.stringify(payload);
  return target.inject({ method: 'POST', url: path, headers: hostSignedHeaders(path, body), payload: body });
}

/** Entrega un evento del bus a la app, firmado como lo hace el host. */
export async function deliverEvent(
  target: FastifyInstance,
  event: { type: string; orgId: string; payload: Record<string, unknown>; id?: string },
  options: { path?: string; secret?: string } = {},
) {
  const path = options.path ?? '/api/v1/internal/events';
  const envelope = { id: event.id ?? `evt-${randomUUID()}`, type: event.type, orgId: event.orgId, occurredAt: new Date().toISOString(), payload: event.payload };
  const body = JSON.stringify(envelope);
  return target.inject({ method: 'POST', url: path, headers: hostSignedHeaders(path, body, options.secret), payload: body });
}

export type PeerHandler = (path: string, body: Record<string, unknown>) => Promise<unknown>;

export interface FakeHostState {
  /** userId|resource → nivel. Un recurso sin regla devuelve null en modo "direct". */
  rules: Map<string, AccessLevel>;
  /** userId|projectId → nivel para `project:<id>` en modo "resolve" (por defecto 'none'). */
  projectAccess: Map<string, AccessLevel>;
  /** userId|projectId → rol y acciones que el host devuelve en `details` (contrato 1.1.0). Sin entrada no se envía `details`. */
  projectDetails: Map<string, { role: 'admin' | 'member' | null; actions: ('view' | 'create' | 'edit' | 'delete' | 'execute')[] }>;
  /** projectId → datos que devolverá /internal/projects/lookup (si no está, devuelve project: null). */
  projects: Map<string, Record<string, unknown>>;
  /** orgId|userId → datos del usuario (solo se devuelven los miembros de la organización pedida). */
  users: Map<string, { id: string; email: string; fullName: string; avatarUrl?: string | null }>;
  /** orgId|teamId → equipo. */
  teams: Map<string, { id: string; name: string }>;
  /** Códigos de traspaso de sesión que el host canjeará (un solo uso). */
  handoffs: Map<string, HandoffRedeemResponse>;
  activities: ActivityInput[];
  notifications: NotificationInput[];
  /** Eventos publicados por la app en el bus. */
  published: EventEnvelope[];
  /** Llamadas de la app a otras apps (relay): appKey destino → manejador simulado de esa app. */
  peers: Map<string, PeerHandler>;
  relayed: { target: string; path: string; body: Record<string, unknown> }[];
  accessQueries: number;
  down: boolean;
}

/** Comprueba la firma v2 de la app como el host real (secreto propio, ruta, nonce y cuerpo). */
function verifyAppSignature(appKey: string, secret: string) {
  const seen = new Set<string>();
  return (request: FastifyRequest, raw: string) => {
    const signed = readV2Headers(request.headers);
    if (!signed || signed.appId !== appKey || !verifyV2(secret, signed, { method: request.method, path: request.url, body: raw })) {
      throw new UnauthorizedError('Firma de la petición interna inválida', 'INTERNAL_SIGNATURE_INVALID');
    }
    if (seen.has(signed.nonce)) throw new UnauthorizedError('Petición interna repetida', 'INTERNAL_REPLAY');
    seen.add(signed.nonce);
  };
}

export function createFakeHost(appKey: string, secret: string = TEST_APP_SECRET) {
  const state: FakeHostState = {
    rules: new Map(),
    projectAccess: new Map(),
    projectDetails: new Map(),
    projects: new Map(),
    users: new Map(),
    teams: new Map(),
    handoffs: new Map(),
    activities: [],
    notifications: [],
    published: [],
    peers: new Map(),
    relayed: [],
    accessQueries: 0,
    down: false,
  };

  const routes: Record<string, (body: Record<string, unknown>) => Promise<unknown>> = {
    '/internal/access/query': async (body) => {
      state.accessQueries += 1;
      const { userId, items } = body as { userId: string; items: { resource: string; mode: 'resolve' | 'direct' }[] };
      const results: Record<string, AccessLevel | null> = {};
      const details: Record<string, unknown> = {};
      for (const { resource, mode } of items) {
        const rule = state.rules.get(`${userId}|${resource}`) ?? null;
        if (mode === 'direct') results[resource] = rule;
        else if (resource.startsWith('project:')) {
          results[resource] = state.projectAccess.get(`${userId}|${resource.slice(8)}`) ?? 'none';
          const detail = state.projectDetails.get(`${userId}|${resource.slice(8)}`);
          if (detail) details[resource] = detail;
        }
        else results[resource] = rule ?? 'edit';
      }
      return Object.keys(details).length > 0 ? { results, details } : { results };
    },
    '/internal/projects/lookup': async (body) => ({ project: state.projects.get(body['projectId'] as string) ?? null }),
    '/internal/projects/list': async (body) => ({ projects: [...state.projects.values()].filter((p) => p['orgId'] === body['orgId']) }),
    '/internal/users/lookup': async (body) => ({
      users: (body['userIds'] as string[]).flatMap((id) => state.users.get(`${body['orgId']}|${id}`) ?? []),
    }),
    '/internal/teams/lookup': async (body) => ({
      teams: (body['teamIds'] as string[]).flatMap((id) => state.teams.get(`${body['orgId']}|${id}`) ?? []),
    }),
    '/internal/activities': async (body) => {
      state.activities.push(body as unknown as ActivityInput);
      return { status: 'recorded' };
    },
    '/internal/notifications': async (body) => {
      state.notifications.push(body as unknown as NotificationInput);
      return { created: (body['recipientIds'] as string[]).length };
    },
    '/internal/auth/handoff/redeem': async (body) => {
      const claims = state.handoffs.get(body['code'] as string);
      if (!claims) throw new UnauthorizedError('Código de traspaso no válido o caducado', 'HANDOFF_INVALID');
      state.handoffs.delete(body['code'] as string);
      return claims;
    },
    '/internal/events/publish': async (body) => {
      state.published.push(body as unknown as EventEnvelope);
      return { status: 'accepted' };
    },
  };

  const verify = verifyAppSignature(appKey, secret);
  const app: FastifyInstance = Fastify();
  app.setErrorHandler(errorHandler);
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => done(null, body));
  app.post('/*', async (request, reply) => {
    const raw = request.body as string;
    verify(request, raw);
    const body = JSON.parse(raw) as Record<string, unknown>;
    const relay = /^\/internal\/relay\/([^/]+)\/(.+)$/.exec(request.url);
    if (relay) {
      const [, target, path] = relay;
      state.relayed.push({ target, path, body });
      const peer = state.peers.get(target);
      if (!peer) return reply.status(404).send({ success: false, error: { code: 'RELAY_TARGET_NOT_FOUND', message: target, statusCode: 404 } });
      return peer(path, body);
    }
    const handler = routes[request.url];
    if (!handler) return reply.status(404).send({ success: false, error: { code: 'NOT_FOUND', message: request.url, statusCode: 404 } });
    return handler(body);
  });

  /** fetch que entrega las peticiones directamente a este host simulado (sin red). */
  const fetchImpl = (async (input: string, init: RequestInit) => {
    if (state.down) throw new Error('ECONNREFUSED');
    await app.ready();
    const res = await app.inject({
      method: (init.method ?? 'POST') as 'POST',
      url: new URL(input).pathname,
      headers: init.headers as Record<string, string>,
      payload: init.body as string,
    });
    return new Response(res.body, { status: res.statusCode });
  }) as typeof fetch;

  return { app, state, fetchImpl, baseUrl: 'http://host.test', secret };
}
