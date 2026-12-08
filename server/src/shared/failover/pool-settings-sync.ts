import { currentPoolSettings, poolSettingsSchema, type PoolSettings } from './pool-settings';

export interface PoolSettingsSyncOptions {
  /** Ajustes que el host tiene guardados para este servidor. */
  fetch: () => Promise<unknown>;
  apply: (settings: PoolSettings) => void;
  info: (message: string) => void;
  warn: (message: string, error?: unknown) => void;
}

const sameSettings = (a: PoolSettings, b: PoolSettings): boolean => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

/**
 * Mantiene los ajustes de conexión al día con los que el Owner fija en el host. Una respuesta inválida o un host caído
 * dejan los ajustes vigentes: nunca se aplica algo que no pase el esquema.
 */
export function createPoolSettingsSync(options: PoolSettingsSyncOptions) {
  async function refresh(): Promise<void> {
    const parsed = poolSettingsSchema.safeParse(await options.fetch());
    if (!parsed.success) {
      options.warn('Ajustes de conexión del host no válidos: se mantienen los actuales');
      return;
    }
    if (sameSettings(parsed.data, currentPoolSettings())) return;
    options.apply(parsed.data);
    options.info('Ajustes de conexión a la base de datos actualizados desde el host');
  }

  return {
    refresh,
    startPolling(intervalMs: number): void {
      setInterval(() => void refresh().catch((error) => options.warn('No se pudieron leer los ajustes de conexión del host', error)), intervalMs).unref();
    },
  };
}
