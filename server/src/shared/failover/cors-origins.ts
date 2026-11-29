import type { DiscoveryClient } from './discovery-client';

export const MAX_REMOTE_ORIGINS = 50;
export const DEFAULT_REFRESH_INTERVAL_MS = 5 * 60_000;

/** Solo `https://host[:puerto]` sin ruta, credenciales ni comodines; el resto se descarta. */
export function sanitizeRemoteOrigins(raw: unknown): { accepted: string[]; rejected: number } {
  const accepted = new Set<string>();
  let rejected = 0;
  for (const candidate of Array.isArray(raw) ? raw : []) {
    const origin = typeof candidate === 'string' ? httpsOriginOf(candidate.trim()) : null;
    if (origin && accepted.size < MAX_REMOTE_ORIGINS) accepted.add(origin);
    else rejected++;
  }
  return { accepted: [...accepted], rejected };
}

function httpsOriginOf(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === value.replace(/\/$/, '').toLowerCase() ? url.origin : null;
  } catch {
    return null;
  }
}

export interface RemoteOrigins {
  /** Orígenes publicados por AGHFailover (último valor bueno si Discovery no responde). */
  current(): ReadonlySet<string>;
  refresh(): Promise<void>;
  start(): void;
  stop(): void;
}

export interface RemoteOriginsOptions {
  discovery: Pick<DiscoveryClient, 'activeServer'>;
  intervalMs?: number;
  onRejected?: (count: number) => void;
  onError?: (error: unknown) => void;
}

export function createRemoteOrigins(options: RemoteOriginsOptions): RemoteOrigins {
  let origins: ReadonlySet<string> = new Set();
  let timer: NodeJS.Timeout | null = null;

  async function refresh(): Promise<void> {
    try {
      const { data } = await options.discovery.activeServer();
      if (!Array.isArray(data.corsOrigins)) return;
      const { accepted, rejected } = sanitizeRemoteOrigins(data.corsOrigins);
      origins = new Set(accepted);
      if (rejected > 0) options.onRejected?.(rejected);
    } catch (error) {
      options.onError?.(error);
    }
  }

  return {
    current: () => origins,
    refresh,
    start() {
      if (timer) return;
      timer = setInterval(() => void refresh(), options.intervalMs ?? DEFAULT_REFRESH_INTERVAL_MS);
      timer.unref();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}
