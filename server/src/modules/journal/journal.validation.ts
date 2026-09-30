import { z } from 'zod';

export const createJournalSchema = z.object({
  content: z.string().min(1).max(5000),
  areaId: z.string().nullable().optional(),
  goalId: z.string().nullable().optional(),
});

export const updateJournalSchema = z.object({
  content: z.string().min(1).max(5000).optional(),
});

export const listJournalSchema = z.object({
  areaId: z.string().optional(),
  goalId: z.string().optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(200).optional().default(30),
});
