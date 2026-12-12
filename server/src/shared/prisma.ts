import { PrismaClient } from '@prisma/client';
import { createOutageWriteQueue, modelsFromDmmf, type QueuedWrite } from './failover/outage-write-queue';
import { isReadOperation, retryOnConnectivityError } from './failover/retry-on-connectivity';
import { failoverSettingsFromProcessEnv, isFailoverEnabled } from './failover/failover-settings';
import { swappableProxy } from './failover/swappable-client';
import { clientGraceMs, currentPoolSettings, sameSettings, setPoolSettings, withPoolParams, type PoolSettings } from './failover/pool-settings';
import { createRetiringClients } from './failover/retiring-clients';

let enqueueOutageWrite: ((write: QueuedWrite) => void) | undefined;
/** Activa la cola duradera de escrituras durante un corte (la registra el arranque cuando la cola está abierta). */
export const setOutageWriteEnqueue = (enqueue: ((write: QueuedWrite) => void) | undefined): void => {
  enqueueOutageWrite = enqueue;
};
const outageWrites = createOutageWriteQueue({
  models: modelsFromDmmf(),
  enqueue: (write) => {
    if (!enqueueOutageWrite) throw new Error('La cola duradera de escrituras no está activa');
    enqueueOutageWrite(write);
  },
  excludeModels: new Set((process.env.OUTBOX_EXCLUDE_MODELS ?? '').split(',').map((name) => name.trim()).filter(Boolean)),
  warn: (message) => console.warn(message),
  captureContext: undefined,
});

const createClient = (url?: string): PrismaClient =>
  new PrismaClient({ log: ['error', 'warn'], ...(url ? { datasources: { db: { url: withPoolParams(url, currentPoolSettings()) } } } : {}) }).$extends({ query: { $allOperations: ({ model, operation, args, query, __internalParams }: { model?: string; operation: string; args: unknown; query: (args: unknown) => Promise<unknown>; __internalParams?: { transaction?: unknown } }) =>
          outageWrites.intercept({
            model,
            operation,
            args,
            inTransaction: Boolean(__internalParams?.transaction),
            execute: (finalArgs) => retryOnConnectivityError(() => query(finalArgs), undefined, { idempotent: isReadOperation(operation) }),
          }) } }) as unknown as PrismaClient;

type Client = ReturnType<typeof createClient>;

const holder: { current: Client; url: string } = { current: createClient(process.env.DATABASE_URL || undefined), url: process.env.DATABASE_URL ?? '' };

/** `prisma` delega en el cliente vigente para poder cambiar de nodo o de ajustes de conexión sin reiniciar. */
const failoverSettings = failoverSettingsFromProcessEnv(process.env);
/** El seguimiento de la base de datos activa necesita AGHFailover, el cluster y el token de servicio. */
export const databaseFailoverEnabled = isFailoverEnabled(failoverSettings) && Boolean(failoverSettings.dbCluster && failoverSettings.serviceToken);
export const prisma: Client = swappableProxy(holder);

export const currentDatabaseUrl = (): string => holder.url;

/** Un pool antiguo por cada cambio reciente; más allá de este número el más antiguo se cierra sin esperar su gracia. */
const MAX_RETIRING_CLIENTS = 2;
const retiring = createRetiringClients<Client>({ max: MAX_RETIRING_CLIENTS });

/** Pasa a usar otra base de datos; el cliente anterior termina sus consultas en curso (`graceMs`) y se cierra después. */
export function replaceDatabaseUrl(url: string, graceMs: number = clientGraceMs()): void {
  const previous = holder.current;
  holder.current = createClient(url);
  holder.url = url;
  retiring.retire(previous, graceMs);
}

/** Aplica los ajustes de conexión que fija el Owner en el host: el pool se recrea con ellos y el anterior se cierra tras su gracia. Los mismos ajustes no recrean nada. */
export function applyPoolSettings(settings: PoolSettings): void {
  if (sameSettings(settings, currentPoolSettings())) return;
  setPoolSettings(settings);
  if (holder.url) replaceDatabaseUrl(holder.url);
}

/** Apagado del proceso: cierra el pool vigente y los que aún se estaban retirando, para no dejar sesiones abiertas en PostgreSQL. */
export async function closeDatabase(): Promise<void> {
  await Promise.all([holder.current.$disconnect().catch(() => undefined), retiring.closeAll()]);
}

export type Db = typeof prisma;
export type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];
