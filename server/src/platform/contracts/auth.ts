import { z } from 'zod';
import { idSchema } from './common';

/** Único emisor de tokens: el host. Los emisores y audiencias anteriores al renombrado ya no se aceptan. */
export const APP_TOKEN_ISSUER = 'gradualhq';

export const appTokenClaimsSchema = z.object({
  sub: idSchema,
  email: z.string().email(),
  name: z.string().optional(),
  org: idSchema.optional(),
  orgSlug: z.string().min(1).optional(),
  role: z.string().min(1).optional(),
  /** Capacidades del rol del usuario en esta app (aud). */
  caps: z.array(z.string()).optional(),
  aud: z.string().min(1),
  iss: z.literal(APP_TOKEN_ISSUER),
  iat: z.number().int(),
  exp: z.number().int(),
});

/** Canje del código de traspaso de sesión (un solo uso, 60 s) que el host entrega al navegador: el servidor de la app lo canjea firmando. */
export const handoffRedeemRequestSchema = z.object({ code: z.string().min(20).max(200) });
export const handoffRedeemResponseSchema = z.object({
  sub: idSchema,
  email: z.string().email(),
  name: z.string().optional(),
  locale: z.string().optional(),
  /** El host solo deja iniciar sesión con el correo verificado; la app no debe vincular ni crear cuentas si es `false`. Ausente en hosts anteriores. */
  emailVerified: z.boolean().optional(),
  /** Foto del usuario en el host (subida o de Google); `null` si no tiene. Ausente en hosts anteriores. */
  avatarUrl: z.string().nullable().optional(),
  org: z.object({ id: idSchema, slug: z.string().min(1), name: z.string() }),
  role: z.string().min(1),
  caps: z.array(z.string()),
  params: z.record(z.string()),
});

export type AppTokenClaims = z.infer<typeof appTokenClaimsSchema>;
export type HandoffRedeemResponse = z.infer<typeof handoffRedeemResponseSchema>;
