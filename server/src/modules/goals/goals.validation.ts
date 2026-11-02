import { z } from 'zod';

const dateString = z.string().max(40).refine((value) => !Number.isNaN(Date.parse(value)), 'Fecha no válida');

export const createGoalSchema = z.object({
  title: z.string().min(1, 'El título es obligatorio').max(300),
  description: z.string().max(5000).optional(),
  type: z.enum(['anual', 'trimestral_90d', 'semanal']),
  areaId: z.string().min(1, 'El área es obligatoria'),
  projectId: z.string().optional().nullable(),
  parentId: z.string().optional().nullable(),
  startDate: dateString.optional().nullable(),
  endDate: dateString.optional().nullable(),
  progress: z.number().int().min(0).max(100).optional(),
  progressMode: z.enum(['manual', 'automatic']).optional(),
  pointsTarget: z.number().int().positive().nullable().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().default('medium'),
  color: z.string().regex(/^#[0-9A-F]{6}$/i).nullable().optional(),
}).refine(
  (data) => data.progressMode !== 'automatic' || (data.pointsTarget != null && data.pointsTarget > 0),
  { message: 'La meta de puntos es obligatoria en modo automático', path: ['pointsTarget'] }
);

const subtaskSchema = z.object({
  id: z.string().max(100),
  title: z.string().max(500),
  isCompleted: z.boolean(),
  cardId: z.string().nullable().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().default('medium'),
});

export const updateGoalSchema = z.object({
  title: z.string().min(1).max(300).optional(),
  description: z.string().max(5000).optional().nullable(),
  type: z.enum(['anual', 'trimestral_90d', 'semanal']).optional(),
  areaId: z.string().optional(),
  projectId: z.string().optional().nullable(),
  parentId: z.string().optional().nullable(),
  startDate: dateString.optional().nullable(),
  endDate: dateString.optional().nullable(),
  progress: z.number().int().min(0).max(100).optional(),
  status: z.enum(['activo', 'completado', 'archivado']).optional(),
  subtasks: z.array(subtaskSchema).max(200).optional(),
  progressMode: z.enum(['manual', 'automatic']).optional(),
  pointsTarget: z.number().int().positive().nullable().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  color: z.string().regex(/^#[0-9A-F]{6}$/i).nullable().optional(),
});

export const listGoalsSchema = z.object({
  areaId: z.string().optional(),
  projectId: z.string().optional(),
  tipo: z.enum(['anual', 'trimestral_90d']).optional(),
  status: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const createKeyResultSchema = z.object({
  title: z.string().min(1).max(200),
  unit: z.string().max(30).nullable().optional(),
  targetValue: z.number().optional().default(100),
  currentValue: z.number().optional().default(0),
});

export const updateKeyResultSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  unit: z.string().max(30).nullable().optional(),
  targetValue: z.number().optional(),
  currentValue: z.number().optional(),
  isDone: z.boolean().optional(),
  position: z.number().optional(),
});
