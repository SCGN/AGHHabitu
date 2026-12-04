import { Injectable, inject } from '@angular/core';
import { ConfigService } from './config.service';

const AUTH_BASE_TTL_MS = 30_000;
const DISCOVERY_TIMEOUT_MS = 5_000;

/**
 * Integración con AGHFailover. Con `failoverApp` en config.json, todas las llamadas a la API van directas al backend activo
 * que indica Discovery (las rutas `/auth/*` con la cookie HttpOnly y el resto sin credenciales).
 */
@Injectable({ providedIn: 'root' })
export class FailoverApi {
  private readonly config = inject(ConfigService);
  private cached: { base: string; at: number } | null = null;
  private resolving: Promise<string> | null = null;

  get enabled(): boolean {
    return !!this.config.config().failoverApp;
  }

  /** Base de la API: el backend activo si hay AGHFailover; si no, la `apiUrl` de siempre. */
  async activeBase(): Promise<string> {
    const { apiUrl } = this.config.config();
    if (!this.enabled) return apiUrl;
    if (this.cached && Date.now() - this.cached.at < AUTH_BASE_TTL_MS) return this.cached.base;
    this.resolving ??= this.resolve().finally(() => (this.resolving = null));
    return this.resolving;
  }

  private async resolve(): Promise<string> {
    const { apiUrl, failoverApp, failoverDiscovery, failoverEmergency } = this.config.config();
    const api = new URL(apiUrl);
    const apiPath = api.pathname.replace(/\/+$/, '');
    const origins = failoverDiscovery.length > 0 ? failoverDiscovery : [api.origin];
    try {
      const base = await Promise.any(origins.map((origin) => this.discover(origin, failoverApp!, apiPath)));
      this.cached = { base, at: Date.now() };
      return base;
    } catch {
      // Ninguna instancia de Discovery respondió: se usa la última conocida o el backend de emergencia.
    }
    const [emergency] = failoverEmergency;
    return this.cached?.base ?? (emergency ? `${emergency}${apiPath}` : apiUrl);
  }

  /** Se consultan todas las instancias a la vez: una dormida (p. ej. en Render) no retrasa a la que ya responde. */
  private async discover(origin: string, failoverApp: string, apiPath: string): Promise<string> {
    const response = await fetch(`${origin}/api/v1/active-server?app=${encodeURIComponent(failoverApp)}`, { signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`Discovery ${origin}: HTTP ${response.status}`);
    const { baseUrl } = (await response.json()) as { baseUrl?: string };
    if (!baseUrl) throw new Error(`Discovery ${origin}: sin baseUrl`);
    return `${baseUrl.replace(/\/+$/, '')}${apiPath}`;
  }
}
