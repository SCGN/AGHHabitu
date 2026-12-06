export interface FailoverSettings {
  /** Proxy de AGHFailover. Vacío = AGHFailover desactivado (comportamiento sin failover). */
  proxyUrl?: string;
  /** Instancias de Discovery por orden (principal y mirrors). Sin ellas, el propio proxy. */
  discoveryUrls: string[];
  /** Valor de `X-Failover-App` de esta app. */
  appKey: string;
  /** Cluster de base de datos en AGHFailover. */
  dbCluster?: string;
  /** Token de servicio para `/api/v1/active-database/connection`. */
  serviceToken?: string;
  /** Nombre de este nodo (solo informativo). */
  nodeName: string;
  /** Une los orígenes CORS publicados por AGHFailover a los configurados en local. */
  corsSync: boolean;
}

export interface FailoverEnv {
  FAILOVER_PROXY_URL?: string;
  FAILOVER_DISCOVERY_URLS: string[];
  FAILOVER_APP_KEY: string;
  FAILOVER_DB_CLUSTER?: string;
  FAILOVER_SERVICE_TOKEN?: string;
  FAILOVER_NODE_NAME: string;
  FAILOVER_CORS_SYNC?: boolean;
}

const withoutTrailingSlash = (url: string): string => url.replace(/\/+$/, '');

export function failoverSettingsFrom(env: FailoverEnv): FailoverSettings {
  const proxyUrl = env.FAILOVER_PROXY_URL ? withoutTrailingSlash(env.FAILOVER_PROXY_URL) : undefined;
  const mirrors = env.FAILOVER_DISCOVERY_URLS.map(withoutTrailingSlash);
  return {
    proxyUrl,
    discoveryUrls: mirrors.length > 0 ? mirrors : proxyUrl ? [proxyUrl] : [],
    appKey: env.FAILOVER_APP_KEY,
    dbCluster: env.FAILOVER_DB_CLUSTER,
    serviceToken: env.FAILOVER_SERVICE_TOKEN,
    nodeName: env.FAILOVER_NODE_NAME,
    corsSync: env.FAILOVER_CORS_SYNC === true,
  };
}

export const isFailoverEnabled = (settings: FailoverSettings): boolean => Boolean(settings.proxyUrl);

/** Lectura directa del entorno (sin la validación de `config`), para módulos que se cargan antes que ella. */
export function failoverSettingsFromProcessEnv(env: NodeJS.ProcessEnv): FailoverSettings {
  const text = (value: string | undefined) => value?.trim() || undefined;
  return failoverSettingsFrom({
    FAILOVER_PROXY_URL: text(env.FAILOVER_PROXY_URL),
    FAILOVER_DISCOVERY_URLS: (env.FAILOVER_DISCOVERY_URLS ?? '').split(',').map((item) => item.trim()).filter(Boolean),
    FAILOVER_APP_KEY: text(env.FAILOVER_APP_KEY) ?? 'gradualhq',
    FAILOVER_DB_CLUSTER: text(env.FAILOVER_DB_CLUSTER),
    FAILOVER_SERVICE_TOKEN: text(env.FAILOVER_SERVICE_TOKEN),
    FAILOVER_NODE_NAME: text(env.FAILOVER_NODE_NAME) ?? 'local',
    FAILOVER_CORS_SYNC: text(env.FAILOVER_CORS_SYNC)?.toLowerCase() === 'true',
  });
}
