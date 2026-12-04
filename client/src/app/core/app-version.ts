import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';

/** Sello de compilación `mmyyddhhmm` en UTC: mes, año (2 cifras), día, hora y minuto. */
export function buildStamp(builtAt: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${two(builtAt.getUTCMonth() + 1)}${two(builtAt.getUTCFullYear() % 100)}${two(builtAt.getUTCDate())}${two(builtAt.getUTCHours())}${two(builtAt.getUTCMinutes())}`;
}

/** `v1.0.1.mmyyddhhmm`; sin fecha válida, solo la versión. */
export function versionLabel(version: string, builtAt?: string): string {
  const date = builtAt ? new Date(builtAt) : null;
  return date && !Number.isNaN(date.getTime()) ? `v${version}.${buildStamp(date)}` : `v${version}`;
}

/** Versión de esta app, leída de `version.json` (lo escribe `scripts/write-version.mjs` al arrancar o compilar). */
@Injectable({ providedIn: 'root' })
export class AppVersion {
  readonly label = signal('');

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const response = await fetch('version.json', { cache: 'no-store' });
      if (!response.ok) return;
      const data = (await response.json()) as { version?: unknown; builtAt?: unknown };
      if (typeof data.version === 'string') this.label.set(versionLabel(data.version, typeof data.builtAt === 'string' ? data.builtAt : undefined));
    } catch {
      // sin version.json la etiqueta simplemente no se muestra
    }
  }
}

@Component({
  selector: 'app-version',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (version.label(); as label) { <small class="app-version" title="Versión de la aplicación">{{ label }}</small> }`,
})
export class AppVersionLabel {
  protected readonly version = inject(AppVersion);
}
