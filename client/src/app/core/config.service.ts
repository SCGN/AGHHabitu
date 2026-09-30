import { Injectable, signal } from '@angular/core';
import { canonicalAppKey } from '@gradualhq/contracts/schemas';

export interface AppConfig {
  /** API de GradualHQ (login, app-token). Solo se usa en modo autónomo. */
  gradualhqApiUrl: string;
  /** API de GradualHQ Habitu. En modo embebido la entrega el host (GradualSession.apiBaseUrl). */
  apiUrl: string;
  appKey: string;
  /** Client ID público de Google Identity Services; vacío oculta el login con Google. */
  googleClientId: string;
}

const DEFAULTS: AppConfig = {
  gradualhqApiUrl: 'http://localhost:3000/api/v1',
  apiUrl: 'http://localhost:3003/api/v1',
  appKey: 'gradualhq-habitu',
  googleClientId: '',
};

const trim = (url: string) => url.replace(/\/+$/, '');

/** Configuración de despliegue leída en runtime de /config.json: sin recompilar entre desarrollo y producción. */
@Injectable({ providedIn: 'root' })
export class ConfigService {
  private readonly _config = signal<AppConfig>(DEFAULTS);
  readonly config = this._config.asReadonly();

  async load(): Promise<void> {
    try {
      const response = await fetch('config.json', { cache: 'no-store' });
      if (!response.ok) return;
      const loaded = (await response.json()) as Partial<AppConfig> & { flowbaseApiUrl?: string };
      const hostApiUrl = loaded.gradualhqApiUrl ?? loaded.flowbaseApiUrl;
      this._config.set({
        gradualhqApiUrl: trim(typeof hostApiUrl === 'string' ? hostApiUrl : DEFAULTS.gradualhqApiUrl),
        apiUrl: trim(typeof loaded.apiUrl === 'string' ? loaded.apiUrl : DEFAULTS.apiUrl),
        appKey: canonicalAppKey(loaded.appKey ?? DEFAULTS.appKey),
        googleClientId: typeof loaded.googleClientId === 'string' ? loaded.googleClientId : DEFAULTS.googleClientId,
      });
    } catch {
      // Sin config.json se usan los valores por defecto.
    }
  }
}
