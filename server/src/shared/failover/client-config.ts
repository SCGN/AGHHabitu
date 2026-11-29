import { isFailoverEnabled, type FailoverSettings } from './failover-settings';

/**
 * Campos de `config.json` del cliente cuando la app está tras AGHFailover: la API se consume por el proxy con la clave de la app.
 * Sin AGHFailover no añade nada (el cliente usa su `apiUrl` de siempre).
 */
export function failoverClientConfig(settings: FailoverSettings): { apiUrl?: string; failoverApp?: string; failoverDiscovery?: string[] } {
  if (!isFailoverEnabled(settings)) return {};
  return {
    apiUrl: `${settings.proxyUrl}/api/v1`,
    failoverApp: settings.appKey,
    ...(settings.discoveryUrls.length > 0 && settings.discoveryUrls[0] !== settings.proxyUrl ? { failoverDiscovery: settings.discoveryUrls } : {}),
  };
}
