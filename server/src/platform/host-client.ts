import { randomUUID } from 'node:crypto';
import type { EventEnvelope } from './contracts/events';
import { canonicalPath, signedHeadersV2 } from './signature-v2';

export class HostCallError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    /** Código de error que devolvió el host en el cuerpo (`error.code`), si lo había. */
    public readonly code?: string,
    /** Ruta del host a la que se llamó (sin parámetros), para diagnosticar fallos de conexión. */
    public readonly url?: string,
  ) {
    super(message);
  }
}

export interface HostClientOptions {
  /** Raíz del host (no /api/v1): las rutas internas cuelgan de /internal. */
  hostBaseUrl: string;
  appKey: string;
  /** Secreto propio de esta app (lo deriva el host: `npm run app-secret -- <appKey>`). */
  appSecret: string;
  keyVersion: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

async function errorCodeOf(res: Response): Promise<string | undefined> {
  try {
    const code = ((await res.json()) as { error?: { code?: unknown } } | null)?.error?.code;
    return typeof code === 'string' ? code : undefined;
  } catch {
    return undefined;
  }
}

/** Única salida de la app hacia la plataforma: toda llamada va firmada (v2) con el secreto propio de la app. */
export function createHostClient(options: HostClientOptions) {
  const doFetch = options.fetchImpl ?? fetch;
  const base = options.hostBaseUrl.replace(/\/?$/, '/');

  async function post<T>(path: string, payload: unknown): Promise<T> {
    const body = JSON.stringify(payload);
    const url = new URL(path.replace(/^\//, ''), base);
    const headers = signedHeadersV2(options.appSecret, {
      appId: options.appKey,
      keyVersion: options.keyVersion,
      method: 'POST',
      path: canonicalPath(url.toString()),
      body,
    });
    let res: Response;
    try {
      res = await doFetch(url.toString(), {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body,
        signal: AbortSignal.timeout(options.timeoutMs ?? 5000),
      });
    } catch (error) {
      throw new HostCallError(error instanceof Error ? error.message : String(error), undefined, undefined, `${url.origin}${url.pathname}`);
    }
    if (!res.ok) throw new HostCallError(`HTTP ${res.status}`, res.status, await errorCodeOf(res), `${url.origin}${url.pathname}`);
    return (await res.json()) as T;
  }

  return {
    post,
    /** Llamada síncrona a otra app a través del host, que comprueba permisos y la reenvía firmada al destino. */
    relay: <T>(targetApp: string, path: string, payload: { orgId: string }) => post<T>(`/internal/relay/${targetApp}/${path.replace(/^\//, '')}`, payload),
    publish: (envelope: EventEnvelope) => post<{ status: 'accepted' | 'duplicate' }>('/internal/events/publish', envelope),
  };
}

export type HostClient = ReturnType<typeof createHostClient>;

export interface EventPublisherOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  onError?: (message: string, error: unknown) => void;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Publica en el bus del host, que persiste el evento y lo entrega a las apps suscritas. Se publica en segundo plano
 * con reintentos (host caído o 5xx): la operación de negocio nunca espera ni falla por un evento.
 */
export function createEventPublisher(host: HostClient, options: EventPublisherOptions = {}) {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 200;
  const sleep = options.sleep ?? defaultSleep;
  const report = options.onError ?? ((message: string, error: unknown) => console.error(message, error));
  const inflight = new Set<Promise<unknown>>();

  async function deliver(envelope: EventEnvelope): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await host.publish(envelope);
        return;
      } catch (error) {
        const retryable = !(error instanceof HostCallError) || error.status === undefined || error.status >= 500 || error.status === 429;
        if (!retryable || attempt >= maxAttempts) throw error;
        await sleep(baseDelayMs * 2 ** (attempt - 1));
      }
    }
  }

  return {
    publishInBackground(type: string, orgId: string, payload: Record<string, unknown>): void {
      const envelope: EventEnvelope = { id: randomUUID(), type, orgId, occurredAt: new Date().toISOString(), payload };
      const delivery: Promise<unknown> = deliver(envelope)
        .catch((error) => report(`No se pudo publicar ${type} en el bus del host`, error))
        .finally(() => inflight.delete(delivery));
      inflight.add(delivery);
    },
    /** Espera a las publicaciones en curso (apagado ordenado y tests). */
    async flush(): Promise<void> {
      await Promise.allSettled([...inflight]);
    },
  };
}

export type EventPublisher = ReturnType<typeof createEventPublisher>;
