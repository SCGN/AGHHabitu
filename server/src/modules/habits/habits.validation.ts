import { z } from 'zod';

export const createHabitSchema = z.object({
  areaId: z.string().min(1),
  title: z.string().min(1).max(150),
  icon: z.string().nullable().optional(),
  color: z.string().regex(/^#[0-9A-F]{6}$/i).optional().default('#6C5CE7'),
  frequency: z.enum(['daily', 'weekly']).optional().default('daily'),
  targetPerWeek: z.number().int().min(1).max(7).optional().default(7),
});

export const updateHabitSchema = z.object({
  title: z.string().min(1).max(150).optional(),
  icon: z.string().nullable().optional(),
  color: z.string().regex(/^#[0-9A-F]{6}$/i).optional(),
  frequency: z.enum(['daily', 'weekly']).optional(),
  targetPerWeek: z.number().int().min(1).max(7).optional(),
  isArchived: z.boolean().optional(),
});

export const toggleCheckinSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const listHabitsSchema = z.object({
  areaId: z.string().optional(),
});
