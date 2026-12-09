import type { ActiveDatabase } from './active-database';

/** Avisa del error a AGHFailover sin retener la respuesta: la consulta a Discovery puede tardar decenas de segundos. */
export function notifyActiveDatabase(failover: Pick<ActiveDatabase, 'onError'> | undefined, error: unknown): void {
  failover?.onError(error).catch(() => undefined);
}
