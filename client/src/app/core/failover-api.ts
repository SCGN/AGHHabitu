import { Injectable, inject } from '@angular/core';
import { ConfigService } from './config.service';

export const FAILOVER_APP_HEADER = 'X-Failover-App';
const AUTH_BASE_TTL_MS = 30_000;
const DISCOVERY_TIMEOUT_MS = 5_000;

/**
 * Integración con AGHFailover. Con `failoverApp` en config.json, las llamadas a la API van por el proxy con la cabecera
 * `X-Failover-App` y sin credenciales (el proxy no admite cookies); las rutas `/auth/*`, que usan la cookie HttpOnly,
 * van directas al backend activo que indica Discovery.
 */
@Injectable({ providedIn: 'root' })
export class FailoverApi {
  private readonly config = inject(ConfigService);
  private cached: { base: string; at: number } | null = null;
  private resolving: Promise<string> | null = null;

  get enabled(): boolean {
    return !!this.config.config().failoverApp;
  }

  headers(): Record<string, string> {
    const app = this.config.config().failoverApp;
    return app ? { [FAILOVER_APP_HEADER]: app } : {};
  }

  /** Base de la API para `/auth/*`: el backend activo si hay AGHFailover; si no, la `apiUrl` de siempre. */
  async authBase(): Promise<string> {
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
