import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config({ path: path.join(__dirname, '../../.env'), override: false, quiet: true });

const csv = z.string().transform((value) => value.split(',').map((item) => item.trim()).filter(Boolean));
const optionalUrl = z.string().url().optional().or(z.literal('').transform(() => undefined));

const envSchema = z.object({
  PORT: z.coerce.number().default(3003),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().url(),
  /** Raíz del host (sin /api/v1): de ahí cuelgan /internal y /.well-known/jwks.json. */
  HOST_BASE_URL: z.string().url().default('http://localhost:3000'),
  /** Claves públicas del host para verificar tokens. Por defecto, el JWKS de HOST_BASE_URL. */
  HOST_JWKS_URL: optionalUrl,
  /** Secreto propio de esta app (firma v2). Lo deriva el host: `npm run app-secret -- gradualhq-habitu`. */
  GRADUALHQ_APP_SECRET: z.string().min(32),
  GRADUALHQ_KEY_VERSION: z.coerce.number().int().min(1).default(1),
  CORS_ORIGINS: csv.default('http://localhost:4200,http://localhost:4203'),
  FAILOVER_APP_KEY: z.string().default('gradualhq-habitu'),
  /** Proxies de confianza para X-Forwarded-For (lista de IP/CIDR, 'loopback', o 'true'/'false'). Por defecto solo el proxy local: un cliente directo no puede falsear su IP. */
  TRUST_PROXY: z.string().default('loopback').transform((value) => (value === 'true' ? true : value === 'false' ? false : value.split(',').map((item) => item.trim()).filter(Boolean))),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Variables de entorno inválidas:', parsed.error.format());
  process.exit(1);
}

export const config = parsed.data;
export const APP_KEY = 'gradualhq-habitu';
export const HOST_JWKS_URL = config.HOST_JWKS_URL ?? new URL('.well-known/jwks.json', config.HOST_BASE_URL.replace(/\/?$/, '/')).toString();
