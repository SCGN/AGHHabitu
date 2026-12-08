import { z } from 'zod';
import { idSchema } from './common';

export const trashItemSchema = z.object({
  id: idSchema,
  app: z.string().min(1),
  type: z.string().min(1),
  name: z.string(),
  deletedAt: z.string(),
  parentRef: z.object({ type: z.string(), id: idSchema }).nullable().optional(),
});

export const trashListResponseSchema = z.object({
  items: z.array(trashItemSchema),
});

export const metricsSummarySchema = z.object({
  app: z.string().min(1),
  counters: z.record(z.number()),
});

export const searchHitSchema = z.object({
  app: z.string().min(1),
  type: z.string().min(1),
  id: idSchema,
  title: z.string(),
  snippet: z.string().nullable().optional(),
  rank: z.number().optional(),
  url: z.string().nullable().optional(),
});

export const searchResponseSchema = z.object({
  hits: z.array(searchHitSchema),
});

export const activityInputSchema = z.object({
  orgId: idSchema,
  projectId: z.string().nullable().optional(),
  actorId: idSchema,
  entityType: z.string().min(1),
  entityId: idSchema,
  action: z.string().min(1),
  changes: z.record(z.unknown()).nullable().optional(),
  metadata: z.record(z.unknown()).nullable().optional(),
});

export const notificationInputSchema = z.object({
  orgId: idSchema,
  recipientIds: z.array(idSchema).min(1),
  type: z.string().min(1),
  title: z.string().min(1),
  body: z.string().nullable().optional(),
  entityType: z.string().nullable().optional(),
  entityId: z.string().nullable().optional(),
  projectId: z.string().nullable().optional(),
  actorId: z.string().nullable().optional(),
});

export const projectLookupRequestSchema = z.object({ projectId: idSchema });

export const projectLookupResponseSchema = z.object({
  project: z
    .object({
      projectId: idSchema,
      orgId: idSchema,
      name: z.string(),
      slug: z.string(),
      prefix: z.string(),
      color: z.string().optional(),
      icon: z.string().nullable().optional(),
      isArchived: z.boolean().optional(),
      deletedAt: z.string().nullable().optional(),
    })
    .nullable(),
});

export const projectListRequestSchema = z.object({ orgId: idSchema });

export const projectListResponseSchema = z.object({
  projects: z.array(projectLookupResponseSchema.shape.project.unwrap()),
});

/** Alta de un proyecto en el host por cuenta de un usuario; el host aplica la misma política que su propia API. */
export const projectCreateRequestSchema = z.object({
  orgId: idSchema,
  actorId: idSchema,
  name: z.string().trim().min(2).max(100),
  prefix: z.string().trim().min(2).max(5).optional(),
  color: z.string().max(20).nullable().optional(),
  icon: z.string().max(40).nullable().optional(),
});

export const projectCreateResponseSchema = z.object({ project: projectLookupResponseSchema.shape.project.unwrap() });

export const userLookupRequestSchema = z.object({ orgId: idSchema, userIds: z.array(idSchema).min(1).max(100) });

/** Solo devuelve usuarios que son miembros de la organización indicada. */
export const userLookupResponseSchema = z.object({
  users: z.array(z.object({ id: idSchema, email: z.string(), fullName: z.string(), avatarUrl: z.string().nullable().optional() })),
});

export const teamLookupRequestSchema = z.object({ orgId: idSchema, teamIds: z.array(idSchema).min(1).max(100) });

/** Solo devuelve equipos de la organización indicada. */
export const teamLookupResponseSchema = z.object({ teams: z.array(z.object({ id: idSchema, name: z.string() })) });

export type TeamLookupResponse = z.infer<typeof teamLookupResponseSchema>;
export type UserLookupResponse = z.infer<typeof userLookupResponseSchema>;
export type ProjectCreateRequest = z.infer<typeof projectCreateRequestSchema>;
export type ProjectListResponse = z.infer<typeof projectListResponseSchema>;
export type ProjectLookupResponse = z.infer<typeof projectLookupResponseSchema>;
export type NotificationInput = z.infer<typeof notificationInputSchema>;
export type TrashItem = z.infer<typeof trashItemSchema>;
export type MetricsSummary = z.infer<typeof metricsSummarySchema>;
export type SearchHit = z.infer<typeof searchHitSchema>;
export type ActivityInput = z.infer<typeof activityInputSchema>;
