export const FAILOVER_APP_HEADER = 'X-Failover-App';

/** `fetch` que identifica la app ante el proxy de AGHFailover; sin clave, devuelve el `fetch` tal cual. */
export function withFailoverHeader(fetchImpl: typeof fetch, appKey: string | undefined): typeof fetch {
  if (!appKey) return fetchImpl;
  return ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set(FAILOVER_APP_HEADER, appKey);
    return fetchImpl(input, { ...init, headers });
  }) as typeof fetch;
}

/** Cabeceras con la clave de AGHFailover, o `undefined` si no hay clave (p. ej. para `createRemoteJWKSet`). */
export const failoverHeaders = (appKey: string | undefined): Record<string, string> | undefined => (appKey ? { [FAILOVER_APP_HEADER]: appKey } : undefined);
