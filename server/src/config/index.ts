import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config({ path: path.join(__dirname, '../../.env'), override: false, quiet: true });
// Nombre de la variable anterior al renombrado a GradualHQ; se acepta hasta retirar los alias de compatibilidad.
process.env['GRADUALHQ_EVENTS_SECRET'] ??= process.env['FLOW_EVENTS_SECRET'];

const pem = z
  .string()
  .min(50)
  .transform((value) => value.replace(/\\n/g, '\n'));

const csv = z.string().transform((value) => value.split(',').map((item) => item.trim()).filter(Boolean));

const envSchema = z.object({
  PORT: z.coerce.number().default(3003),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().url(),
  /** Clave PÚBLICA de GradualHQ: esta app solo verifica tokens, nunca los emite. */
  JWT_PUBLIC_KEY: pem,
  GRADUALHQ_EVENTS_SECRET: z.string().min(16),
  /** Raíz del host (sin /api/v1): de ahí cuelga /internal. */
  HOST_BASE_URL: z.string().url().default('http://localhost:3000'),
  CORS_ORIGINS: csv.default('http://localhost:4200,http://localhost:4203'),
  FAILOVER_APP_KEY: z.string().default('gradualhq-habitu'),
  /** URL base de la API de GradualHQ Kanban (con /api/v1). Vacío = Kanban no instalado: se degrada sin fallar. */
  PEER_KANBAN_URL: z.string().url().optional().or(z.literal('').transform(() => undefined)),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Variables de entorno inválidas:', parsed.error.format());
  process.exit(1);
}

export const config = parsed.data;
export const APP_KEY = 'gradualhq-habitu';
