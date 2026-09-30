import { z } from 'zod';

const rankPackEnum = z.enum(['expedition', 'military', 'nautical', 'corporate']);

export const createAreaSchema = z.object({
  name: z.string().min(1).max(100),
  icon: z.string().nullable().optional(),
  color: z.string().regex(/^#[0-9A-F]{6}$/i).optional().default('#6C5CE7'),
  purpose: z.string().nullable().optional(),
  weight: z.number().min(0.1).max(5).optional().default(1),
  rankPack: rankPackEnum.optional().default('expedition'),
});

export const updateAreaSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  icon: z.string().nullable().optional(),
  color: z.string().regex(/^#[0-9A-F]{6}$/i).optional(),
  purpose: z.string().nullable().optional(),
  weight: z.number().min(0.1).max(5).optional(),
  rankPack: rankPackEnum.optional(),
});

export const assignProjectToAreaSchema = z.object({
  projectId: z.string().uuid(),
});
