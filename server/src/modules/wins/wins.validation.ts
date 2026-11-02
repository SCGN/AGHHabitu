import { z } from 'zod';

export const createWinSchema = z.object({
  cardId: z.string().uuid().nullable().optional(),
  cardTitle: z.string().min(1).max(500),
  areaId: z.string().uuid().nullable().optional(),
  goalId: z.string().uuid().nullable().optional(),
  reflectionNote: z.string().max(5000).nullable().optional(),
  completedAt: z.string().datetime().nullable().optional(),
});

export const updateWinSchema = z.object({
  reflectionNote: z.string().max(5000).nullable().optional(),
  areaId: z.string().uuid().nullable().optional(),
});

export const listWinsSchema = z.object({
  areaId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(500).optional().default(20),
});
