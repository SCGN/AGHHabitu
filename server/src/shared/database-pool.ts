import { applyPoolSettings } from './prisma';
import { createPoolSettingsSync } from './failover/pool-settings-sync';
import { services } from './services';

const REFRESH_INTERVAL_MS = 60_000;

/** Aplica los ajustes de conexión que el Owner fijó en el host y los mantiene al día; un host caído no impide arrancar. */
export async function startPoolSettingsSync(log: { info: (message: string) => void; warn: (message: string) => void }): Promise<void> {
  const sync = createPoolSettingsSync({
    fetch: () => services().kit.databasePool.get(),
    apply: applyPoolSettings,
    info: (message) => log.info(message),
    warn: (message, error) => log.warn(error instanceof Error ? `${message}: ${error.message}` : message),
  });
  await sync.refresh().catch((error) => log.warn(`No se pudieron leer los ajustes de conexión del host: ${error instanceof Error ? error.message : String(error)}`));
  sync.startPolling(REFRESH_INTERVAL_MS);
}
