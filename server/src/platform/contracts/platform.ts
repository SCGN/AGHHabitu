import { z } from 'zod';
import { idSchema } from './common';

/** Versiones mayores de la plataforma de frontend con las que un remoto debe coincidir para cargarse por federación. */
export const platformVersionsSchema = z.object({
  angular: z.string().min(1),
  rxjs: z.string().min(1),
  nativeFederation: z.string().min(1),
});

/** GET /api/v1/platform/config: lo que una app necesita para integrarse con el host sin compartir código. */
export const platformConfigSchema = z.object({
  apiVersion: z.string(),
  platform: platformVersionsSchema,
  jwksUrl: z.string().url(),
  specUrl: z.string().url(),
  tokenIssuer: z.string(),
  signingVersion: z.number().int(),
});

/** GET {app}/manifest.json: lo que cada app declara de sí misma; el host lo lee en el sondeo de salud. */
export const appManifestSchema = z.object({
  appKey: z.string().min(1),
  angular: z.string().min(1),
  rxjs: z.string().min(1),
  nativeFederation: z.string().min(1),
  apiVersion: z.string().optional(),
});

export const jwkSchema = z.object({
  kty: z.literal('RSA'),
  n: z.string(),
  e: z.string(),
  kid: z.string(),
  alg: z.literal('RS256'),
  use: z.literal('sig'),
});
export const jwksSchema = z.object({ keys: z.array(jwkSchema) });

export const introspectionRequestSchema = z.object({ token: z.string().min(1) });
export const introspectionResponseSchema = z.union([
  z.object({ active: z.literal(false) }),
  z.object({
    active: z.literal(true),
    sub: idSchema,
    email: z.string(),
    aud: z.string(),
    org: z.string().nullable(),
    orgSlug: z.string().nullable(),
    role: z.string().nullable(),
    exp: z.number().int(),
  }),
]);

export const eventPublishResponseSchema = z.object({ status: z.enum(['accepted', 'duplicate']) });

export type PlatformVersions = z.infer<typeof platformVersionsSchema>;
export type PlatformConfig = z.infer<typeof platformConfigSchema>;
export type AppManifest = z.infer<typeof appManifestSchema>;
export type IntrospectionResponse = z.infer<typeof introspectionResponseSchema>;
