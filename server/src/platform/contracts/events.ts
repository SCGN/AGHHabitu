import { z } from 'zod';
import { idSchema } from './common';

export const eventEnvelopeSchema = z.object({
  id: idSchema,
  type: z.string().min(1),
  orgId: idSchema,
  occurredAt: z.string(),
  payload: z.record(z.unknown()),
});

/** Kanban → Habitu: una tarjeta vinculada a un objetivo se archivó o desarchivó. Habitu calcula el % con su meta. */
export const cardProgressChangedSchema = z.object({
  cardId: idSchema,
  goalId: idSchema,
  archivedCount: z.number().int().min(0),
});

/** Kanban → Habitu: cambió el título o el estado (hecha/no hecha) de una tarjeta; sincroniza acciones semanales. */
export const cardUpdatedSchema = z.object({
  cardId: idSchema,
  parentCardId: z.string().nullable().optional(),
  title: z.string().optional(),
  isDone: z.boolean().optional(),
  /** Solo cuando `isDone` cambia a true: Habitu registra el logro en el área del proyecto. */
  projectId: idSchema.optional(),
  completedAt: z.string().nullable().optional(),
  /** La tarjeta dejó de ser subtarea de esta tarjeta: Habitu la quita de las subtareas de la acción vinculada. */
  detachedFromCardId: idSchema.optional(),
});

/** Kanban → Habitu: una tarjeta se eliminó; Habitu deshace sus vínculos (acciones semanales y subtareas de objetivos). */
export const cardDeletedSchema = z.object({
  cardId: idSchema,
  parentCardId: z.string().nullable().optional(),
  goalId: z.string().nullable().optional(),
});

/** Habitu → Kanban: se eliminó un objetivo; las tarjetas que lo referenciaban lo sueltan. */
export const goalDeletedSchema = z.object({ goalId: idSchema });

/** Habitu → Kanban: un objetivo se creó o cambió (título, color, estado o proyecto). */
export const goalUpsertedSchema = z.object({
  goalId: idSchema,
  projectId: z.string().nullable(),
  title: z.string(),
  color: z.string().nullable(),
  status: z.string(),
});

export const docPageDeletedSchema = z.object({
  pageId: idSchema,
});

export const userUpdatedSchema = z.object({
  userId: idSchema,
  email: z.string().email(),
  fullName: z.string().optional(),
  avatarUrl: z.string().nullable().optional(),
});

export const projectUpsertedSchema = z.object({
  projectId: idSchema,
  /** Organización actual del proyecto: cambia cuando el proyecto se mueve a otra organización. */
  orgId: idSchema.optional(),
  name: z.string(),
  slug: z.string(),
  prefix: z.string(),
  color: z.string().optional(),
  icon: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  isArchived: z.boolean().optional(),
  deletedAt: z.string().nullable().optional(),
  isNew: z.boolean().optional(),
  createdById: z.string().optional(),
});

/** Borrado físico del proyecto: las apps eliminan lo que cuelga de él. */
/** Aprovisionamiento (host → apps con `provisionEnabled`): la organización cambió de nombre o dirección. */
export const organizationUpsertedSchema = z.object({ orgId: idSchema, name: z.string(), slug: z.string() });

/** Aprovisionamiento: la organización se eliminó; las apps cierran su cuenta local. */
export const organizationPurgedSchema = z.object({ orgId: idSchema });

/** Aprovisionamiento: alta o cambio de rol de un miembro (`role`: owner | admin | member | viewer, el de la organización del host). */
export const memberUpsertedSchema = z.object({
  orgId: idSchema,
  userId: idSchema,
  email: z.string().email(),
  fullName: z.string().optional(),
  role: z.string().min(1),
});

/** Aprovisionamiento: el usuario salió de la organización. */
export const memberRemovedSchema = z.object({ orgId: idSchema, userId: idSchema });

/** Aprovisionamiento (RGPD): el usuario se eliminó del host; cada app borra su cuenta y anonimiza su rastro. */
export const userPurgedSchema = z.object({ userId: idSchema });

/** Aprovisionamiento: el administrador cambió los ajustes de una app para la organización. */
export const settingsUpdatedSchema = z.object({ appKey: z.string().min(1), settings: z.record(z.unknown()) });

export const projectPurgedSchema = z.object({
  projectId: idSchema,
});

export const EVENT_TYPES = {
  cardProgressChanged: 'card.progress_changed',
  cardUpdated: 'card.updated',
  cardDeleted: 'card.deleted',
  goalDeleted: 'goal.deleted',
  goalUpserted: 'goal.upserted',
  docPageDeleted: 'docpage.deleted',
  userUpdated: 'user.updated',
  projectUpserted: 'project.upserted',
  projectPurged: 'project.purged',
  organizationUpserted: 'organization.upserted',
  organizationPurged: 'organization.purged',
  memberUpserted: 'member.upserted',
  memberRemoved: 'member.removed',
  userPurged: 'user.purged',
  settingsUpdated: 'settings.updated',
} as const;

export type EventEnvelope = z.infer<typeof eventEnvelopeSchema>;
export type CardProgressChanged = z.infer<typeof cardProgressChangedSchema>;
export type CardDeleted = z.infer<typeof cardDeletedSchema>;
export type CardUpdated = z.infer<typeof cardUpdatedSchema>;
export type GoalDeleted = z.infer<typeof goalDeletedSchema>;
export type GoalUpserted = z.infer<typeof goalUpsertedSchema>;
export type DocPageDeleted = z.infer<typeof docPageDeletedSchema>;
export type UserUpdated = z.infer<typeof userUpdatedSchema>;
export type ProjectUpserted = z.infer<typeof projectUpsertedSchema>;
export type ProjectPurged = z.infer<typeof projectPurgedSchema>;
