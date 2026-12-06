import type { DiscoveryClient } from './discovery-client';

export type RefreshOutcome = 'unchanged' | 'switched' | 'unavailable';

export interface ActiveDatabaseOptions {
  discovery: Pick<DiscoveryClient, 'databaseConnection'>;
  currentUrl: () => string;
  /** Pasa a usar la URL indicada (contiene credenciales: no se registra). */
  apply: (url: string) => void;
  info?: (message: string) => void;
  warn?: (message: string) => void;
  /** Separación mínima entre renovaciones provocadas por errores. */
  minRetryMs?: number;
  /** Abre conexiones nuevas contra la misma URL: las que abrió un nodo en solo lectura siguen así aunque se promueva. */
  reconnect?: () => void;
  /** Separación mínima entre reconexiones provocadas por errores de solo lectura. */
  minReconnectMs?: number;
  now?: () => number;
}

export interface ActiveDatabase {
  refresh(): Promise<RefreshOutcome>;
  /** Llamar con los errores de la app: si indican pérdida de la base, vuelve a consultar el nodo activo. */
  onError(error: unknown): Promise<void>;
  startPolling(intervalMs: number): () => void;
}

const CONNECTIVITY_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', '25006', '57P01', '08006']);
const CONNECTIVITY_MESSAGE =
  /read-only transaction|can't reach database server|connection (?:refused|reset|terminated)|terminating connection|server closed the connection|ECONNREFUSED|ECONNRESET|ETIMEDOUT/i;

/** ¿La base de datos rechazó una escritura por estar en solo lectura (réplica sin promover o conexión abierta antes de promoverla)? */
export function isReadOnlyError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return code === '25006' || (typeof message === 'string' && /25006|read-only transaction/i.test(message));
}

/** ¿Indica el error que la base de datos activa dejó de ser accesible o de aceptar escrituras? */
export function isConnectivityError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (typeof code === 'string' && CONNECTIVITY_CODES.has(code)) return true;
  return typeof message === 'string' && CONNECTIVITY_MESSAGE.test(message);
}

export function createActiveDatabase(options: ActiveDatabaseOptions): ActiveDatabase {
  const now = options.now ?? Date.now;
  const minRetryMs = options.minRetryMs ?? 2000;
  const minReconnectMs = options.minReconnectMs ?? 15_000;
  const info = options.info ?? (() => undefined);
  const warn = options.warn ?? (() => undefined);
  let inFlight: Promise<RefreshOutcome> | undefined;
  let lastErrorRefresh = Number.NEGATIVE_INFINITY;
  let lastReconnect = Number.NEGATIVE_INFINITY;

  async function resolve(): Promise<RefreshOutcome> {
    try {
      const { data } = await options.discovery.databaseConnection();
      if (data.url === options.currentUrl()) return 'unchanged';
      options.apply(data.url);
      info(`Base de datos activa: ${data.activeNode} (cluster ${data.cluster})`);
      return 'switched';
    } catch (error) {
      warn(`AGHFailover no entregó la base de datos activa (${error instanceof Error ? error.name : 'error'}); se mantiene la actual.`);
      return 'unavailable';
    }
  }

  const refresh = (): Promise<RefreshOutcome> => {
    inFlight ??= resolve().finally(() => {
      inFlight = undefined;
    });
    return inFlight;
  };

  return {
    refresh,
    async onError(error) {
      if (!isConnectivityError(error) || now() - lastErrorRefresh < minRetryMs) return;
      lastErrorRefresh = now();
      const outcome = await refresh();
      if (outcome !== 'switched' && isReadOnlyError(error) && options.reconnect && now() - lastReconnect >= minReconnectMs) {
        lastReconnect = now();
        options.reconnect();
        info('La base de datos activa rechazó una escritura por solo lectura: se abren conexiones nuevas.');
      }
    },
    startPolling(intervalMs) {
      const timer = setInterval(() => void refresh(), intervalMs);
      timer.unref();
      return () => clearInterval(timer);
    },
  };
}
