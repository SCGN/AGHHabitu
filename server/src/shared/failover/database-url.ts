/**
 * La URL que entrega AGHFailover no lleva parámetros de conexión (p. ej. `sslmode`): los nodos remotos suelen exigir TLS y rechazan
 * la conexión sin cifrar. Los parámetros que falten se toman de la `DATABASE_URL` configurada; los que trae AGHFailover mandan.
 */
export function withConfiguredParams(activeUrl: string, configuredUrl: string | undefined): string {
  if (!configuredUrl) return activeUrl;
  let configured: URL;
  let active: URL;
  try {
    configured = new URL(configuredUrl);
    active = new URL(activeUrl);
  } catch {
    return activeUrl;
  }
  for (const [name, value] of configured.searchParams) {
    if (!active.searchParams.has(name)) active.searchParams.set(name, value);
  }
  return active.toString();
}
