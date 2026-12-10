const PREFIX = 'gradualhq.cache.';
/** Se incrementa al cambiar la forma de lo guardado: lo de otra versión se ignora. */
const VERSION = 1;
const MAX_AGE_MS = 7 * 24 * 60 * 60_000;
/** Las listas de entrada son pequeñas; algo mayor no se guarda para no llenar el almacenamiento del navegador. */
const MAX_CHARS = 400_000;

interface Entry<T> {
  v: number;
  savedAt: number;
  value: T;
}

const keyOf = (scope: string, resource: string) => `${PREFIX}${scope}.${resource}`;

export function readCached<T>(scope: string, resource: string): T | null {
  try {
    const entry = JSON.parse(localStorage.getItem(keyOf(scope, resource)) ?? 'null') as Entry<T> | null;
    return entry && entry.v === VERSION && Date.now() - entry.savedAt < MAX_AGE_MS ? entry.value : null;
  } catch {
    return null;
  }
}

export function writeCached<T>(scope: string, resource: string, value: T): void {
  try {
    const serialized = JSON.stringify({ v: VERSION, savedAt: Date.now(), value } satisfies Entry<T>);
    if (serialized.length <= MAX_CHARS) localStorage.setItem(keyOf(scope, resource), serialized);
    else localStorage.removeItem(keyOf(scope, resource));
  } catch {
    // sin almacenamiento (o lleno): solo se pierde la aceleración de la próxima apertura
  }
}

export function removeCached(scope: string, resource: string): void {
  try {
    localStorage.removeItem(keyOf(scope, resource));
  } catch {
    // nada que borrar
  }
}

/** Borra la caché de todas las personas y cuentas de este navegador: al cerrar o perder la sesión. */
export function clearDataCache(): void {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
  } catch {
    // nada que borrar
  }
}
