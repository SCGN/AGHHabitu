import { PrismaClient } from '@prisma/client';
import { retryOnConnectivityError } from './failover/retry-on-connectivity';
import { failoverSettingsFromProcessEnv, isFailoverEnabled } from './failover/failover-settings';
import { swappableProxy } from './failover/swappable-client';
import { clientGraceMs, currentPoolSettings, setPoolSettings, withPoolParams, type PoolSettings } from './failover/pool-settings';

const createClient = (url?: string): PrismaClient =>
  new PrismaClient({ log: ['error', 'warn'], ...(url ? { datasources: { db: { url: withPoolParams(url, currentPoolSettings()) } } } : {}) }).$extends({ query: { $allOperations: ({ args, query }: { args: unknown; query: (args: unknown) => Promise<unknown> }) => retryOnConnectivityError(() => query(args)) } }) as unknown as PrismaClient;

type Client = ReturnType<typeof createClient>;

const holder: { current: Client; url: string } = { current: createClient(), url: process.env.DATABASE_URL ?? '' };

/** `prisma` delega en el cliente vigente para poder cambiar de nodo o de ajustes de conexión sin reiniciar. */
const failoverSettings = failoverSettingsFromProcessEnv(process.env);
/** El seguimiento de la base de datos activa necesita AGHFailover, el cluster y el token de servicio. */
export const databaseFailoverEnabled = isFailoverEnabled(failoverSettings) && Boolean(failoverSettings.dbCluster && failoverSettings.serviceToken);
export const prisma: Client = swappableProxy(holder);

export const currentDatabaseUrl = (): string => holder.url;

/** Pasa a usar otra base de datos; el cliente anterior termina sus consultas en curso y se cierra después. */
export function replaceDatabaseUrl(url: string): void {
  const previous = holder.current;
  holder.current = createClient(url);
  holder.url = url;
  setTimeout(() => void previous.$disconnect().catch(() => undefined), clientGraceMs()).unref();
}

/** Aplica los ajustes de conexión que fija el Owner en el host: el pool se recrea con ellos y el anterior se cierra tras su gracia. */
export function applyPoolSettings(settings: PoolSettings): void {
  setPoolSettings(settings);
  if (holder.url) replaceDatabaseUrl(holder.url);
}

export type Db = typeof prisma;
export type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];
