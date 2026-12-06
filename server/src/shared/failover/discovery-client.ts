import type { FailoverSettings } from './failover-settings';

export interface ActiveServerInfo {
  app: string;
  activeServerId: string;
  serverName: string;
  baseUrl: string;
  host: string;
  port: number;
  healthUrl?: string;
  /** Orígenes CORS registrados para la app en AGHFailover (versiones antiguas no lo envían). */
  corsOrigins?: string[];
  servers: { serverId: string; priority: number; health: string; adminState: string; name: string; url: string }[];
}

export interface DatabaseNodeInfo {
  name: string;
  host: string;
  port: number;
  nodeType?: string;
  priority?: number;
  isPromoted?: boolean;
}

export interface ActiveDatabaseInfo {
  cluster: string;
  database: string;
  activeNode: DatabaseNodeInfo;
  standbys: DatabaseNodeInfo[];
}

export interface DatabaseConnectionInfo {
  cluster: string;
  database: string;
  activeNode: string;
  /** Contiene credenciales: solo en memoria, nunca en logs ni respuestas. */
  url: string;
  ttl: number;
}

export interface DiscoveryResult<T> {
  data: T;
  /** URL de Discovery que respondió. */
  source: string;
  /** `true` si no respondió ninguna instancia y se devuelve el último valor conocido. */
  stale: boolean;
}

export class DiscoveryUnavailableError extends Error {
  constructor(readonly attempts: string[]) {
    super(`AGHFailover no responde (${attempts.length} instancia(s) probadas)`);
    this.name = 'DiscoveryUnavailableError';
  }
}

export interface DiscoveryClient {
  activeServer(): Promise<DiscoveryResult<ActiveServerInfo>>;
  activeDatabase(): Promise<DiscoveryResult<ActiveDatabaseInfo>>;
  databaseConnection(): Promise<DiscoveryResult<DatabaseConnectionInfo>>;
}

export interface DiscoveryOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Plazo de `/active-database/connection`: durante una conmutación AGHFailover espera hasta 15 s antes de responder. */
  connectionTimeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_CONNECTION_TIMEOUT_MS = 20_000;

export function createDiscoveryClient(settings: FailoverSettings, options: DiscoveryOptions = {}): DiscoveryClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const connectionTimeoutMs = options.connectionTimeoutMs ?? DEFAULT_CONNECTION_TIMEOUT_MS;
  const lastKnown = new Map<string, { data: unknown; source: string }>();

  async function query<T>(cacheKey: string, path: string, headers: Record<string, string> = {}, timeout = timeoutMs): Promise<DiscoveryResult<T>> {
    const attempts: string[] = [];
    for (const base of settings.discoveryUrls) {
      try {
        const response = await fetchImpl(`${base}${path}`, { headers: { accept: 'application/json', ...headers }, signal: AbortSignal.timeout(timeout) });
        if (!response.ok) {
          attempts.push(`${base}: ${response.status}`);
          continue;
        }
        const data = (await response.json()) as T;
        lastKnown.set(cacheKey, { data, source: base });
        return { data, source: base, stale: false };
      } catch (error) {
        attempts.push(`${base}: ${error instanceof Error ? error.name : 'error'}`);
      }
    }
    const cached = lastKnown.get(cacheKey);
    if (cached) return { data: cached.data as T, source: cached.source, stale: true };
    throw new DiscoveryUnavailableError(attempts);
  }

  const cluster = (): string => {
    if (!settings.dbCluster) throw new Error('FAILOVER_DB_CLUSTER no está configurado');
    return encodeURIComponent(settings.dbCluster);
  };

  return {
    activeServer: () => query('server', `/api/v1/active-server?app=${encodeURIComponent(settings.appKey)}`),
    activeDatabase: () => query('database', `/api/v1/active-database?cluster=${cluster()}`),
    databaseConnection: () => {
      if (!settings.serviceToken) throw new Error('FAILOVER_SERVICE_TOKEN no está configurado');
      // La respuesta lleva credenciales: solo viven en la memoria del proceso (último valor conocido).
      return query('connection', `/api/v1/active-database/connection?cluster=${cluster()}`, { authorization: `Bearer ${settings.serviceToken}` }, connectionTimeoutMs);
    },
  };
}
