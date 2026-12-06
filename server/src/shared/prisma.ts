import { PrismaClient } from '@prisma/client';
import { retryOnConnectivityError } from './failover/retry-on-connectivity';
import { failoverSettingsFromProcessEnv, isFailoverEnabled } from './failover/failover-settings';
import { swappableProxy } from './failover/swappable-client';

const createClient = (url?: string): PrismaClient =>
  new PrismaClient({ log: ['error', 'warn'], ...(url ? { datasources: { db: { url } } } : {}) }).$extends({ query: { $allOperations: ({ args, query }: { args: unknown; query: (args: unknown) => Promise<unknown> }) => retryOnConnectivityError(() => query(args)) } }) as unknown as PrismaClient;

type Client = ReturnType<typeof createClient>;

const OLD_CLIENT_GRACE_MS = 30_000;
const holder: { current: Client; url: string } = { current: createClient(), url: process.env.DATABASE_URL ?? '' };

/** Con AGHFailover activo, `prisma` delega en el cliente vigente para poder conmutar de nodo sin reiniciar. */
const failoverSettings = failoverSettingsFromProcessEnv(process.env);
/** El seguimiento de la base de datos activa necesita AGHFailover, el cluster y el token de servicio. */
export const databaseFailoverEnabled = isFailoverEnabled(failoverSettings) && Boolean(failoverSettings.dbCluster && failoverSettings.serviceToken);
export const prisma: Client = databaseFailoverEnabled ? swappableProxy(holder) : holder.current;

export const currentDatabaseUrl = (): string => holder.url;

/** Pasa a usar otra base de datos; el cliente anterior termina sus consultas en curso y se cierra después. */
export function replaceDatabaseUrl(url: string): void {
  const previous = holder.current;
  holder.current = createClient(url);
  holder.url = url;
  setTimeout(() => void previous.$disconnect().catch(() => undefined), OLD_CLIENT_GRACE_MS).unref();
}

export type Db = typeof prisma;
export type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];
