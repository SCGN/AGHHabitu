import { z } from 'zod';
import { idSchema } from './common';

/**
 * Contrato GradualHQ Kanban ⇄ GradualHQ Habitu. Las tarjetas son de Kanban y los objetivos/acciones semanales de Habitu:
 * ninguna app lee las tablas de la otra. Comandos y consultas van por rutas internas firmadas de Kanban;
 * los cambios se comunican con eventos.
 */

/** Estado de una tarjeta visto desde fuera de Kanban. */
export const cardStateSchema = z.object({
  id: idSchema,
  title: z.string(),
  projectId: idSchema,
  projectName: z.string().nullable(),
  isArchived: z.boolean(),
  isCompleted: z.boolean(),
  /** Posición de su columna en el tablero y nº de columnas: base del % de avance de una subtarea. */
  columnIndex: z.number().int().min(0),
  columnCount: z.number().int().min(0),
  goalId: z.string().nullable().optional(),
});

export const cardStateRequestSchema = z.object({ orgId: idSchema, cardIds: z.array(idSchema).max(500) });
export const cardStateResponseSchema = z.object({ cards: z.array(cardStateSchema) });

export const actionSubtaskSchema = z.object({
  cardId: z.string().nullable().optional(),
  title: z.string(),
  isCompleted: z.boolean(),
});

/** Habitu → Kanban: refleja en la tarjeta vinculada los cambios de una acción semanal. */
export const cardActionSyncRequestSchema = z.object({
  orgId: idSchema,
  actorId: idSchema,
  cardId: idSchema,
  title: z.string().optional(),
  description: z.string().nullable().optional(),
  isCompleted: z.boolean().optional(),
  subtasks: z.array(actionSubtaskSchema).optional(),
});

export const cardActionSyncResponseSchema = z.object({
  card: cardStateSchema.nullable(),
  /** Las subtareas nuevas vuelven con el `cardId` de la subtarjeta creada. */
  subtasks: z.array(actionSubtaskSchema).optional(),
});

export const goalCardStatsRequestSchema = z.object({ orgId: idSchema, goalIds: z.array(idSchema).max(500) });
export const goalCardStatsResponseSchema = z.object({
  stats: z.record(z.object({ archived: z.number().int().min(0), total: z.number().int().min(0) })),
});

/** Kanban → Habitu: datos de objetivos para enlazarlos a tarjetas (validación y chip en la tarjeta). */
export const goalLookupRequestSchema = z.object({ orgId: idSchema, goalIds: z.array(idSchema).min(1).max(500) });
export const goalRefSchema = z.object({
  id: idSchema,
  projectId: z.string().nullable(),
  title: z.string(),
  color: z.string().nullable(),
  status: z.string(),
  isDeleted: z.boolean(),
});
export const goalLookupResponseSchema = z.object({ goals: z.array(goalRefSchema) });

export type GoalRef = z.infer<typeof goalRefSchema>;
export type GoalLookupRequest = z.infer<typeof goalLookupRequestSchema>;
export type GoalLookupResponse = z.infer<typeof goalLookupResponseSchema>;
export type CardState = z.infer<typeof cardStateSchema>;
export type CardStateRequest = z.infer<typeof cardStateRequestSchema>;
export type CardStateResponse = z.infer<typeof cardStateResponseSchema>;
export type ActionSubtask = z.infer<typeof actionSubtaskSchema>;
export type CardActionSyncRequest = z.infer<typeof cardActionSyncRequestSchema>;
export type CardActionSyncResponse = z.infer<typeof cardActionSyncResponseSchema>;
export type GoalCardStatsRequest = z.infer<typeof goalCardStatsRequestSchema>;
export type GoalCardStatsResponse = z.infer<typeof goalCardStatsResponseSchema>;
