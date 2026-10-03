import { z } from 'zod';
import { idSchema } from './common';

export const accessLevelSchema = z.enum(['none', 'view', 'edit']);

/**
 * mode "resolve": nivel efectivo del usuario sobre el recurso (con valores por defecto).
 * mode "direct": solo la regla explícita; null si no existe ninguna (los satélites aplican su propio respaldo).
 */
export const accessQueryItemSchema = z.object({
  resource: z.string().min(1),
  mode: z.enum(['resolve', 'direct']),
});

export const accessQueryRequestSchema = z.object({
  orgId: idSchema,
  userId: idSchema,
  items: z.array(accessQueryItemSchema).min(1).max(100),
});

export const accessQueryResponseSchema = z.object({
  results: z.record(accessLevelSchema.nullable()),
});

export type AccessLevel = z.infer<typeof accessLevelSchema>;
export type AccessQueryRequest = z.infer<typeof accessQueryRequestSchema>;
export type AccessQueryResponse = z.infer<typeof accessQueryResponseSchema>;
