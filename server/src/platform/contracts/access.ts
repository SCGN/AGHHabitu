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

export const projectActionSchema = z.enum(['view', 'create', 'edit', 'delete', 'execute']);

/** Rol del usuario en el proyecto (null si no es miembro) y acciones que puede ejecutar en él. */
export const projectAccessDetailSchema = z.object({
  role: z.enum(['admin', 'member']).nullable(),
  actions: z.array(projectActionSchema),
});

export const accessQueryResponseSchema = z.object({
  results: z.record(accessLevelSchema.nullable()),
  /** Solo para recursos `project:<id>` en modo "resolve". Los satélites que no lo conocen siguen usando `results`. */
  details: z.record(projectAccessDetailSchema).optional(),
});

export type AccessLevel = z.infer<typeof accessLevelSchema>;
export type ProjectActionName = z.infer<typeof projectActionSchema>;
export type ProjectAccessDetail = z.infer<typeof projectAccessDetailSchema>;
export type AccessQueryRequest = z.infer<typeof accessQueryRequestSchema>;
export type AccessQueryResponse = z.infer<typeof accessQueryResponseSchema>;
