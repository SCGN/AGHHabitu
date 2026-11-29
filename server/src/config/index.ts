import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';
import { trustProxy } from './trust-proxy';

dotenv.config({ path: path.join(__dirname, '../../.env'), override: false, quiet: true });

const csv = z.string().transform((value) => value.split(',').map((item) => item.trim()).filter(Boolean));
const optionalText = z.string().optional().or(z.literal('').transform(() => undefined));
const optionalUrl = z.string().url().optional().or(z.literal('').transform(() => undefined));

const envSchema = z.object({
  PORT: z.coerce.number().default(3003),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().url(),
  /** Raíz del host (sin /api/v1): de ahí cuelgan /internal y /.well-known/jwks.json. */
  HOST_BASE_URL: optionalUrl,
  /** Claves públicas del host para verificar tokens. Por defecto, el JWKS de HOST_BASE_URL. */
  HOST_JWKS_URL: optionalUrl,
  /** Secreto propio de esta app (firma v2). Lo deriva el host: `npm run app-secret -- gradualhq-habitu`. */
  GRADUALHQ_APP_SECRET: z.string().min(32),
  GRADUALHQ_KEY_VERSION: z.coerce.number().int().min(1).default(1),
  CORS_ORIGINS: csv.default('http://localhost:4200,http://localhost:4203'),
  FAILOVER_APP_KEY: z.string().default('gradualhq-habitu'),
  // AGHFailover (opcional): sin FAILOVER_PROXY_URL la app se comporta como siempre.
  FAILOVER_PROXY_URL: optionalUrl,
  FAILOVER_DISCOVERY_URLS: csv.default(''),
  FAILOVER_DB_CLUSTER: optionalText,
  FAILOVER_SERVICE_TOKEN: optionalText,
  FAILOVER_NODE_NAME: z.string().default('local'),
  FAILOVER_CORS_SYNC: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  /** Clave del host en AGHFailover: si GradualHQ está tras el proxy, las llamadas al host (JWKS, /internal) la envían. */
  HOST_FAILOVER_APP_KEY: optionalText,
  /** Atributo SameSite de la cookie de sesión. `none` solo si el cliente y la API están en sitios distintos (AGHFailover); fuerza Secure. */
  COOKIE_SAMESITE: z.enum(['strict', 'lax', 'none']).default('strict'),
  /** Proxies de confianza para X-Forwarded-For (lista de IP/CIDR, 'loopback', o 'true'/'false'). Por defecto solo el proxy local: un cliente directo no puede falsear su IP. */
  TRUST_PROXY: trustProxy('loopback'),
  /** Identidad propia (ADR 0002). Clave privada PEM (PKCS#8) del emisor de tokens; sin ella se genera una efímera, solo válida en desarrollo. */
  IAM_JWT_PRIVATE_KEY: z.string().optional().or(z.literal('').transform(() => undefined)).transform((value) => value?.replace(/\\n/g, '\n')),
  IAM_ISSUER: z.string().min(1).default('aghhabitu-iam'),
  /** URL pública del cliente web: los enlaces de los correos cuelgan de ella. */
  IAM_APP_URL: z.string().url().default('http://localhost:4203'),
  /** Correo del Owner raíz: quien se registre con él recibe el rol. */
  IAM_OWNER_EMAIL: z.string().email().optional().or(z.literal('').transform(() => undefined)),
  /** Comprueba las contraseñas nuevas contra filtraciones conocidas (HIBP, k-anonimato). Se desactiva en tests. */
  IAM_PWNED_CHECK: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  /** Correo saliente. Sin SMTP_HOST los correos solo se registran en consola (desarrollo). */
  SMTP_HOST: z.string().optional().or(z.literal('').transform(() => undefined)),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_SECURE: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  SMTP_USER: z.string().optional().or(z.literal('').transform(() => undefined)),
  SMTP_PASSWORD: z.string().optional().or(z.literal('').transform(() => undefined)),
  SMTP_FROM: z.string().default('AGHHabitu <no-reply@localhost>'),
  /** Remitente alternativo: dirección y nombre por separado (tienen prioridad sobre SMTP_FROM). */
  EMAIL_FROM: z.string().optional().or(z.literal('').transform(() => undefined)),
  EMAIL_FROM_NAME: z.string().optional().or(z.literal('').transform(() => undefined)),
  /** Contraseña SMTP en Infisical (Machine Identity). Se usa si SMTP_PASSWORD está vacío. */
  INFISICAL_API_URL_GOOGLE: z.string().optional().or(z.literal('').transform(() => undefined)),
  INFISICAL_CLIENT_ID_GOOGLE: z.string().optional().or(z.literal('').transform(() => undefined)),
  INFISICAL_CLIENT_SECRET_GOOGLE: z.string().optional().or(z.literal('').transform(() => undefined)),
  INFISICAL_PROJECT_ID_GOOGLE: z.string().optional().or(z.literal('').transform(() => undefined)),
  INFISICAL_ENVIRONMENT_GOOGLE: z.string().optional().or(z.literal('').transform(() => undefined)),
  INFISICAL_SECRET_PATH_GOOGLE: z.string().optional().or(z.literal('').transform(() => undefined)),
  /** Nombre del secreto de Infisical que guarda la contraseña de aplicación de Gmail. */
  INFISICAL_SECRET_SMTP_PASSWORD_GOOGLE: z.string().optional().or(z.literal('').transform(() => undefined)),
  /** Login con Google (OAuth, código con popup). Sin GOOGLE_CLIENT_ID el botón avisa de que no está configurado. */
  GOOGLE_CLIENT_ID: z.string().optional().or(z.literal('').transform(() => undefined)),
  GOOGLE_CLIENT_SECRET: z.string().optional().or(z.literal('').transform(() => undefined)),
  /** Nombre del secreto de Infisical con el secreto del cliente OAuth (mismo proyecto que la contraseña SMTP). */
  INFISICAL_SECRET_GOOGLE_CLIENT_SECRET: z.string().optional().or(z.literal('').transform(() => undefined)),
  IAM_IP_PEPPER: z.string().min(8).optional().or(z.literal('').transform(() => undefined)),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Variables de entorno inválidas:', parsed.error.format());
  process.exit(1);
}

export const config = parsed.data;
export const APP_KEY = 'gradualhq-habitu';
export const HOST_JWKS_URL = config.HOST_JWKS_URL ?? (config.HOST_BASE_URL ? new URL('.well-known/jwks.json', config.HOST_BASE_URL.replace(/\/?$/, '/')).toString() : undefined);
