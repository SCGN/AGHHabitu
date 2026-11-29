import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
import path from 'path';
import { failoverSettingsFromProcessEnv, isFailoverEnabled } from './failover/failover-settings';
import { swappableProxy } from './failover/swappable-client';

// Este módulo se carga antes que `config` en algunos puntos de entrada (scripts): lee el mismo .env sin validarlo.
dotenv.config({ path: path.join(__dirname, '../../.env'), override: false, quiet: true });

const OLD_CLIENT_GRACE_MS = 30_000;

const createClient = (url?: string) => new PrismaClient({ log: ['error', 'warn'], ...(url ? { datasources: { db: { url } } } : {}) });

const holder = { current: createClient(), url: process.env.DATABASE_URL ?? '' };

/** Con AGHFailover activo, `prisma` delega en el cliente vigente para poder conmutar de nodo sin reiniciar. */
const failoverSettings = failoverSettingsFromProcessEnv(process.env);
/** El seguimiento de la base de datos activa necesita AGHFailover, el cluster y el token de servicio. */
export const databaseFailoverEnabled = isFailoverEnabled(failoverSettings) && Boolean(failoverSettings.dbCluster && failoverSettings.serviceToken);
export const prisma: PrismaClient = databaseFailoverEnabled ? swappableProxy(holder) : holder.current;

export type Db = typeof prisma;
export type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];

export const currentDatabaseUrl = (): string => holder.url;

/** Pasa a usar otra base de datos; el cliente anterior termina sus consultas en curso y se cierra después. */
export function replaceDatabaseUrl(url: string): void {
  const previous = holder.current;
  holder.current = createClient(url);
  holder.url = url;
  setTimeout(() => void previous.$disconnect().catch(() => undefined), OLD_CLIENT_GRACE_MS).unref();
}
