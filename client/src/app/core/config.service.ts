import { Injectable, signal } from '@angular/core';

export interface HabituConfig {
  /** API de AGHHabitu (identidad y documentos). */
  apiUrl: string;
  appKey: string;
  /** Origen de GradualHQ: el único que puede entregar un código de traspaso por postMessage cuando la app va dentro de su iframe. */
  hostOrigin: string;
  /** Clave de esta app en AGHFailover (`X-Failover-App`). Sin ella, la app no usa AGHFailover. */
  failoverApp?: string;
  /** Instancias de Discovery de AGHFailover (origen sin ruta). Sin ellas, el origen de `apiUrl`. */
  failoverDiscovery: string[];
  /** Backends de emergencia: solo si Discovery no responde y no hay un backend recordado. */
  failoverEmergency: string[];
}

const DEFAULTS: HabituConfig = {
  apiUrl: 'http://localhost:3003/api/v1',
  appKey: 'gradualhq-habitu',
  hostOrigin: 'http://localhost:4200',
  failoverDiscovery: [],
  failoverEmergency: [],
};

const trim = (url: string) => url.replace(/\/+$/, '');
const httpUrls = (value: unknown): string[] => (Array.isArray(value) ? value.filter((url): url is string => typeof url === 'string' && /^https?:\/\//i.test(url)).map(trim) : []);

/** Configuración de despliegue leída en runtime de /config.json: sin recompilar entre desarrollo y producción. */
@Injectable({ providedIn: 'root' })
export class ConfigService {
  private readonly _config = signal<HabituConfig>(DEFAULTS);
  readonly config = this._config.asReadonly();

  async load(): Promise<void> {
    try {
      const response = await fetch('config.json', { cache: 'no-store' });
      if (!response.ok) return;
      const loaded = (await response.json()) as Partial<Record<keyof HabituConfig, unknown>>;
      this._config.set({
        apiUrl: trim(typeof loaded.apiUrl === 'string' ? loaded.apiUrl : DEFAULTS.apiUrl),
        appKey: typeof loaded.appKey === 'string' ? loaded.appKey : DEFAULTS.appKey,
        hostOrigin: typeof loaded.hostOrigin === 'string' ? trim(loaded.hostOrigin) : DEFAULTS.hostOrigin,
        failoverApp: typeof loaded.failoverApp === 'string' && loaded.failoverApp.trim() ? loaded.failoverApp.trim() : undefined,
        failoverDiscovery: httpUrls(loaded.failoverDiscovery),
        failoverEmergency: httpUrls(loaded.failoverEmergency),
      });
    } catch {
      // Sin config.json se usan los valores por defecto.
    }
  }
}
