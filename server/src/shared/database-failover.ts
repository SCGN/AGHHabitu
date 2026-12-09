import { createActiveDatabase } from './failover/active-database';
import { notifyActiveDatabase } from './failover/notify-active-database';
import { createDiscoveryClient, type DiscoveryClient } from './failover/discovery-client';
import { withConfiguredParams } from './failover/database-url';
import { failoverSettingsFromProcessEnv } from './failover/failover-settings';
import { currentDatabaseUrl, databaseFailoverEnabled, replaceDatabaseUrl } from './prisma';

const REFRESH_INTERVAL_MS = 30_000;
/** Las conexiones que rechazaron una escritura por solo lectura ya no sirven: el pool antiguo se cierra pronto. */
const RECONNECT_GRACE_MS = 10_000;

const withConfiguredDatabaseParams = (discovery: DiscoveryClient): Pick<DiscoveryClient, 'databaseConnection'> => ({
  databaseConnection: async () => {
    const result = await discovery.databaseConnection();
    return { ...result, data: { ...result.data, url: withConfiguredParams(result.data.url, process.env.DATABASE_URL) } };
  },
});

/** Seguimiento de la base de datos activa de AGHFailover; `undefined` si AGHFailover no está configurado. */
export const databaseFailover = databaseFailoverEnabled
  ? createActiveDatabase({
      discovery: withConfiguredDatabaseParams(createDiscoveryClient(failoverSettingsFromProcessEnv(process.env))),
      currentUrl: currentDatabaseUrl,
      apply: replaceDatabaseUrl,
      reconnect: () => replaceDatabaseUrl(currentDatabaseUrl(), RECONNECT_GRACE_MS),
      info: (message) => console.log(message),
      warn: (message) => console.warn(message),
    })
  : undefined;

export const reportDatabaseError = (error: unknown): void => notifyActiveDatabase(databaseFailover, error);

/** Resuelve el nodo activo al arrancar y lo vigila en segundo plano. Devuelve la URL con la que arrancar. */
export async function startDatabaseFailover(): Promise<string> {
  if (databaseFailover) {
    await databaseFailover.refresh();
    databaseFailover.startPolling(REFRESH_INTERVAL_MS);
  }
  return currentDatabaseUrl();
}
