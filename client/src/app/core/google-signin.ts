import { Injectable, inject } from '@angular/core';
import { IamSession } from './session';

interface GoogleCodeResponse {
  code?: string;
  error?: string;
}
interface GoogleCodeClient {
  requestCode(): void;
}
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initCodeClient(config: { client_id: string; scope: string; include_granted_scopes: boolean; ux_mode: 'popup'; callback: (response: GoogleCodeResponse) => void; error_callback?: () => void }): GoogleCodeClient;
        };
      };
    };
  }
}

const SCRIPT_URL = 'https://accounts.google.com/gsi/client';

export interface GoogleConfig {
  enabled: boolean;
  clientId: string | null;
}

/** Acceso con Google: Google Identity Services entrega un código en una ventana emergente y el servidor lo canjea con el secreto del cliente. */
@Injectable({ providedIn: 'root' })
export class GoogleSignIn {
  private readonly session = inject(IamSession);
  private script: Promise<void> | null = null;

  private configRequest: Promise<GoogleConfig> | null = null;

  /** La configuración se pide una vez; si falla, se reintenta en la siguiente llamada. */
  config(): Promise<GoogleConfig> {
    this.configRequest ??= this.session.request<GoogleConfig>('/auth/google/config').catch((error: unknown) => {
      this.configRequest = null;
      throw error;
    });
    return this.configRequest;
  }

  /** Descarga la configuración y el script antes del clic: el navegador solo permite abrir la ventana mientras dura la activación del usuario. */
  preload(): void {
    void this.config()
      .then((config) => (config.enabled ? this.loadScript() : undefined))
      .catch(() => undefined);
  }

  private loadScript(): Promise<void> {
    this.script ??= new Promise<void>((resolve, reject) => {
      if (window.google?.accounts) return resolve();
      const element = document.createElement('script');
      element.src = SCRIPT_URL;
      element.async = true;
      element.onload = () => resolve();
      element.onerror = () => {
        this.script = null;
        reject(new Error('No se ha podido cargar Google'));
      };
      document.head.appendChild(element);
    });
    return this.script;
  }

  /** Abre la ventana de Google y devuelve el código de un solo uso. */
  async requestCode(clientId: string): Promise<string> {
    await this.loadScript();
    return new Promise<string>((resolve, reject) => {
      const client = window.google!.accounts.oauth2.initCodeClient({
        client_id: clientId,
        scope: 'openid email profile',
        include_granted_scopes: false,
        ux_mode: 'popup',
        callback: (response) => (response.code ? resolve(response.code) : reject(new Error(response.error ?? 'Acceso cancelado'))),
        error_callback: () => reject(new Error('Acceso con Google cancelado')),
      });
      client.requestCode();
    });
  }
}
