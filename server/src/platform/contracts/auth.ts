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

export type AppTokenClaims = z.infer<typeof appTokenClaimsSchema>;
