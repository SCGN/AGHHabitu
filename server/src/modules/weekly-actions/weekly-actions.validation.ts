import { z } from 'zod';

const subtaskSchema = z.object({
  id: z.string(),
  title: z.string().min(1).max(500),
  isCompleted: z.boolean(),
  cardId: z.string().uuid().nullable().optional(),
});

export const createWeeklyActionSchema = z.object({
  areaId: z.string().uuid(),
  title: z.string().min(1).max(500),
  parentCardId: z.string().uuid().nullable().optional(),
  projectId: z.string().uuid().nullable().optional(),
  projectName: z.string().max(500).nullable().optional(),
  weekNumber: z.number().int().min(1).max(53),
  year: z.number().int().min(2020),
});

export const updateWeeklyActionSchema = z.object({
  title: z.string().min(1).max(500).optional(),
  isCompleted: z.boolean().optional(),
  parentCardId: z.string().uuid().nullable().optional(),
  description: z.string().max(5000).nullable().optional(),
  subtasks: z.array(subtaskSchema).max(200).optional(),
  position: z.number().optional(),
});

export const listWeeklyActionsSchema = z.object({
  weekNumber: z.coerce.number().int().min(1).max(53),
  year: z.coerce.number().int().min(2020),
  areaId: z.string().uuid().optional(),
});

export const archiveWeekSchema = z.object({
  weekNumber: z.number().int().min(1).max(53),
  year: z.number().int().min(2020),
});
