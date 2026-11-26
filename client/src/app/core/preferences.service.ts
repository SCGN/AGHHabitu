import { Injectable, inject, signal } from '@angular/core';
import { AccountApi, type Preferences } from './account-api';

export const THEMES = [
  { id: 'system', name: 'Sistema' },
  { id: 'light', name: 'Claro' },
  { id: 'dark', name: 'Oscuro' },
  { id: 'dracula', name: 'Dracula' },
  { id: 'nord', name: 'Nord' },
  { id: 'catppuccin-mocha', name: 'Catppuccin Mocha' },
  { id: 'catppuccin-latte', name: 'Catppuccin Latte' },
  { id: 'tokyo-night', name: 'Tokyo Night' },
  { id: 'gruvbox-dark', name: 'Gruvbox oscuro' },
  { id: 'gruvbox-light', name: 'Gruvbox claro' },
  { id: 'one-dark', name: 'One Dark' },
  { id: 'solarized-dark', name: 'Solarized oscuro' },
  { id: 'solarized-light', name: 'Solarized claro' },
] as const;

export const UI_SCALES = [
  { id: 'compact', name: 'Compacto' },
  { id: 'normal', name: 'Normal' },
  { id: 'large', name: 'Grande' },
  { id: 'xlarge', name: 'Muy grande' },
] as const;

export const NAV_POSITIONS = [
  { id: 'left', name: 'Izquierda' },
  { id: 'right', name: 'Derecha' },
] as const;

const STORAGE_KEY = 'aghhabitu.prefs';
const EMPTY: Preferences = { locale: null, theme: null, uiScale: null, navPosition: null };

function readLocal(): Preferences {
  try {
    return { ...EMPTY, ...(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Preferences>) };
  } catch {
    return EMPTY;
  }
}

/**
 * Apariencia del usuario. Se aplica al instante desde el almacenamiento local (sin parpadeo: `theme-init.js` hace lo mismo
 * antes de arrancar Angular) y se sincroniza con el servidor para seguir al usuario entre dispositivos.
 */
@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly api = inject(AccountApi);
  readonly prefs = signal<Preferences>(readLocal());

  constructor() {
    this.apply(this.prefs());
  }

  private apply(prefs: Preferences): void {
    const root = document.documentElement;
    const set = (name: string, value: string | null) => (value ? root.setAttribute(name, value) : root.removeAttribute(name));
    set('data-theme', prefs.theme);
    set('data-scale', prefs.uiScale);
    root.setAttribute('lang', prefs.locale ?? 'es');
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Sin almacenamiento local solo se pierde la aplicación inmediata al arrancar.
    }
  }

  /** Tras iniciar sesión: lo guardado en el servidor manda sobre lo local. */
  async load(): Promise<void> {
    try {
      const remote = await this.api.getPreferences();
      this.prefs.set(remote);
      this.apply(remote);
    } catch {
      // Sin conexión se conservan las preferencias locales.
    }
  }

  async update(change: Partial<Preferences>): Promise<void> {
    const next = { ...this.prefs(), ...change };
    this.prefs.set(next);
    this.apply(next);
    await this.api.savePreferences(change);
  }
}
