import { createActiveDatabase } from './failover/active-database';
import { createDiscoveryClient } from './failover/discovery-client';
import { failoverSettingsFromProcessEnv } from './failover/failover-settings';
import { currentDatabaseUrl, databaseFailoverEnabled, replaceDatabaseUrl } from './prisma';

const REFRESH_INTERVAL_MS = 30_000;

/** Seguimiento de la base de datos activa de AGHFailover; `undefined` si AGHFailover no está configurado. */
export const databaseFailover = databaseFailoverEnabled
  ? createActiveDatabase({
      discovery: createDiscoveryClient(failoverSettingsFromProcessEnv(process.env)),
      currentUrl: currentDatabaseUrl,
      apply: replaceDatabaseUrl,
      info: (message) => console.log(message),
      warn: (message) => console.warn(message),
    })
  : undefined;

/** Resuelve el nodo activo al arrancar y lo vigila en segundo plano. Devuelve la URL con la que arrancar. */
export async function startDatabaseFailover(): Promise<string> {
  if (databaseFailover) {
    await databaseFailover.refresh();
    databaseFailover.startPolling(REFRESH_INTERVAL_MS);
  }
  return currentDatabaseUrl();
}
