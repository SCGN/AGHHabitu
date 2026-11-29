import type { ActiveDatabaseInfo, ActiveServerInfo, DatabaseNodeInfo, DiscoveryClient, DiscoveryResult } from './discovery-client';
import { isFailoverEnabled, type FailoverSettings } from './failover-settings';

export interface ConnectedNode {
  host: string | null;
  port: number | null;
  database: string | null;
  readOnly: boolean | null;
}

interface DiscoverySection {
  /** `false` si ninguna instancia de AGHFailover respondió y no hay valor previo. */
  reachable: boolean;
  /** `true` si se muestra el último valor conocido porque AGHFailover no responde ahora. */
  stale: boolean;
  source?: string;
  error?: string;
}

export interface FailoverStatus {
  enabled: boolean;
  node: { name: string; appKey: string };
  app?: DiscoverySection & {
    activeServerName?: string;
    activeUrl?: string;
    servers: { name: string; url: string; priority: number; health: string; adminState: string; active: boolean }[];
  };
  database?: DiscoverySection & {
    cluster?: string;
    database?: string;
    activeNode?: DatabaseNodeInfo;
    standbys: DatabaseNodeInfo[];
  };
  /** Base de datos a la que está conectada de verdad esta instancia (no confirmada por AGHFailover si éste no responde). */
  connected: ConnectedNode & { error?: string };
}

export interface FailoverStatusDeps {
  settings: FailoverSettings;
  discovery: DiscoveryClient;
  connectedNode: () => Promise<ConnectedNode>;
}

const failure = (error: unknown): DiscoverySection => ({ reachable: false, stale: false, error: error instanceof Error ? error.name : 'error' });
const section = <T>(result: DiscoveryResult<T>): DiscoverySection => ({ reachable: true, stale: result.stale, source: result.source });

async function appSection(discovery: DiscoveryClient): Promise<NonNullable<FailoverStatus['app']>> {
  try {
    const result = await discovery.activeServer();
    const info: ActiveServerInfo = result.data;
    return {
      ...section(result),
      activeServerName: info.serverName,
      activeUrl: info.baseUrl,
      servers: (info.servers ?? []).map((server) => ({
        name: server.name,
        url: server.url,
        priority: server.priority,
        health: server.health,
        adminState: server.adminState,
        active: server.serverId === info.activeServerId,
      })),
    };
  } catch (error) {
    return { ...failure(error), servers: [] };
  }
}

async function databaseSection(discovery: DiscoveryClient): Promise<NonNullable<FailoverStatus['database']>> {
  try {
    const result = await discovery.activeDatabase();
    const info: ActiveDatabaseInfo = result.data;
    return { ...section(result), cluster: info.cluster, database: info.database, activeNode: info.activeNode, standbys: info.standbys ?? [] };
  } catch (error) {
    return { ...failure(error), standbys: [] };
  }
}

export function createFailoverStatusService(deps: FailoverStatusDeps) {
  return {
    async status(): Promise<FailoverStatus> {
      const base = { node: { name: deps.settings.nodeName, appKey: deps.settings.appKey } };
      const connected = await deps.connectedNode().then(
        (node): FailoverStatus['connected'] => node,
        (error): FailoverStatus['connected'] => ({ host: null, port: null, database: null, readOnly: null, error: error instanceof Error ? error.name : 'error' }),
      );
      if (!isFailoverEnabled(deps.settings)) return { ...base, enabled: false, connected };
      const [app, database] = await Promise.all([appSection(deps.discovery), deps.settings.dbCluster ? databaseSection(deps.discovery) : undefined]);
      return { ...base, enabled: true, app, database, connected };
    },
  };
}
