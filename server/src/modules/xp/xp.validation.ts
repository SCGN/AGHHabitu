import { z } from 'zod';

/**
 * Los valores de XP por acción NO son editables por el usuario (a propósito: si se pudieran
 * subir a placer, se salta todo el balance de dificultad de los rangos). Solo se permite
 * activar/desactivar el sistema completo.
 */
export const updateRankConfigSchema = z.object({
  enabled: z.boolean().optional(),
}).transform((input) => ({
  ...(input.enabled !== undefined && { Enabled: input.enabled }),
}));
