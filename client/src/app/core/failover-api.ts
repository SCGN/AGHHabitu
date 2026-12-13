import { Injectable, inject } from '@angular/core';
import { ConfigService } from './config.service';

const BASE_TTL_MS = 30_000;
const BLOCK_TTL_MS = 120_000;
const DISCOVERY_TIMEOUT_MS = 8_000;
const MAX_ATTEMPTS = 3;
const REMEMBERED_KEY = 'gradualhq.failover';
/** Pasado este tiempo el backend recordado ya no se usa sin consultar antes a Discovery. */
const REMEMBERED_TTL_MS = 12 * 60 * 60_000;

interface RememberedRoute {
  key: string;
  base: string;
  at: number;
}

const trimSlash = (url: string) => url.replace(/\/+$/, '');
const isIdempotent = (method?: string) => ['GET', 'HEAD'].includes((method ?? 'GET').toUpperCase());
const isBackendDown = (status: number) => status === 502 || status === 503 || status === 504;

/**
 * Integración con AGHFailover. Con `failoverApp` en config.json, todas las llamadas a la API van directas al backend activo
 * que indica Discovery (las rutas `/auth/*` con la cookie HttpOnly y el resto sin credenciales). Si ese backend no responde
 * se descarta durante unos segundos y la llamada pasa al siguiente candidato: otra respuesta de Discovery o los backends de emergencia.
 */
@Injectable({ providedIn: 'root' })
export class FailoverApi {
  private readonly config = inject(ConfigService);
  private cached: { base: string; at: number } | null = null;
  private lastDiscovered: string | null = null;
  private resolving: Promise<string> | null = null;
  private readonly blocked = new Map<string, number>();

  get enabled(): boolean {
    return !!this.config.config().failoverApp;
  }

  /** Base de la API: el backend activo si hay AGHFailover; si no, la `apiUrl` de siempre. */
  async activeBase(): Promise<string> {
    const { apiUrl } = this.config.config();
    if (!this.enabled) return apiUrl;
    if (this.cached && Date.now() - this.cached.at < BASE_TTL_MS) return this.cached.base;
    const remembered = this.cached ? null : this.readRemembered();
    if (remembered) {
      this.cached = { base: remembered.base, at: Date.now() };
      void this.startResolving().catch(() => undefined);
      return remembered.base;
    }
    return this.startResolving();
  }

  private startResolving(): Promise<string> {
    this.resolving ??= this.resolve().finally(() => (this.resolving = null));
    return this.resolving;
  }

  private routeKey(): string {
    const { failoverApp, apiUrl } = this.config.config();
    return `${failoverApp}|${apiUrl}`;
  }

  private readRememberedRaw(): RememberedRoute | null {
    return JSON.parse(localStorage.getItem(REMEMBERED_KEY) ?? 'null') as RememberedRoute | null;
  }

  /** Último backend que Discovery dio por activo: se usa al instante al arrancar y Discovery lo confirma (o corrige) en segundo plano. */
  private readRemembered(): RememberedRoute | null {
    try {
      const stored = this.readRememberedRaw();
      const valid = stored && stored.key === this.routeKey() && typeof stored.base === 'string' && Date.now() - stored.at < REMEMBERED_TTL_MS;
      return valid && !this.isBlocked(stored.base) ? stored : null;
    } catch {
      return null;
    }
  }

  private remember(base: string): void {
    try {
      localStorage.setItem(REMEMBERED_KEY, JSON.stringify({ key: this.routeKey(), base, at: Date.now() } satisfies RememberedRoute));
    } catch {
      // sin almacenamiento: solo se pierde la aceleración del próximo arranque
    }
  }

  private forget(base: string): void {
    try {
      if (this.readRememberedRaw()?.base === base) localStorage.removeItem(REMEMBERED_KEY);
    } catch {
      // nada que olvidar
    }
  }

  /** Marca un backend como caído: la siguiente resolución lo evita mientras haya otro candidato. */
  reportFailure(base: string): void {
    this.blocked.set(base, Date.now() + BLOCK_TTL_MS);
    if (this.cached?.base === base) this.cached = null;
    this.forget(base);
  }

  /**
   * `fetch` contra el backend activo. Ante un fallo de conexión (o un 502/503/504 en lecturas) prueba el siguiente candidato;
   * las escrituras solo se reintentan si la conexión ni siquiera llegó a establecerse.
   */
  async fetch(url: (base: string) => string, init: RequestInit = {}): Promise<Response> {
    if (!this.enabled) return fetch(url(await this.activeBase()), init);
    const tried: string[] = [];
    let lastResponse: Response | undefined;
    let lastError: unknown;
    while (tried.length < MAX_ATTEMPTS) {
      const base = await this.activeBase();
      if (tried.includes(base)) break;
      tried.push(base);
      try {
        const response = await fetch(url(base), init);
        if (!isBackendDown(response.status) || !isIdempotent(init.method)) return response;
        lastResponse = response;
      } catch (error) {
        if (init.signal?.aborted) throw error;
        lastError = error;
      }
      this.reportFailure(base);
    }
    if (lastResponse) return lastResponse;
    throw lastError;
  }

  private async resolve(): Promise<string> {
    const { apiUrl, failoverApp, failoverDiscovery, failoverEmergency } = this.config.config();
    const api = new URL(apiUrl);
    const apiPath = api.pathname.replace(/\/+$/, '');
    const origins = failoverDiscovery.length > 0 ? failoverDiscovery : [api.origin];
    const discovered = await Promise.any(origins.map((origin) => this.discover(trimSlash(origin), failoverApp!, apiPath))).catch(() => null);
    if (discovered) this.lastDiscovered = discovered;
    const candidates = [discovered, this.lastDiscovered, ...failoverEmergency.map((url) => `${trimSlash(url)}${apiPath}`)].filter((base): base is string => !!base);
    const base = candidates.find((candidate) => !this.isBlocked(candidate)) ?? candidates[0] ?? apiUrl;
    this.cached = { base, at: Date.now() };
    if (discovered && base === discovered) this.remember(base);
    return base;
  }

  private isBlocked(base: string): boolean {
    return (this.blocked.get(base) ?? 0) > Date.now();
  }

  /** Se consultan todas las instancias a la vez: una dormida (p. ej. en Render) no retrasa a la que ya responde. */
  private async discover(origin: string, failoverApp: string, apiPath: string): Promise<string> {
    const response = await fetch(`${origin}/api/v1/active-server?app=${encodeURIComponent(failoverApp)}`, { signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`Discovery ${origin}: HTTP ${response.status}`);
    const { baseUrl } = (await response.json()) as { baseUrl?: string };
    if (!baseUrl) throw new Error(`Discovery ${origin}: sin baseUrl`);
    return `${trimSlash(baseUrl)}${apiPath}`;
  }
}
