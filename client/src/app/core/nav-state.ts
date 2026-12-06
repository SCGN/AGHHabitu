import { Injectable, computed, signal } from '@angular/core';

const COMPACT_QUERY = '(max-width: 1023.98px)';

/** Estado del menú lateral: cajón en pantallas < 1024 px y panel plegable en escritorio. Copia sincronizada por `scripts/sync-ui.js`. */
@Injectable({ providedIn: 'root' })
export class NavState {
  private readonly query = typeof matchMedia === 'function' ? matchMedia(COMPACT_QUERY) : null;

  readonly compact = signal(this.query?.matches ?? false);
  readonly drawerOpen = signal(false);
  readonly desktopHidden = signal(false);
  readonly open = computed(() => (this.compact() ? this.drawerOpen() : !this.desktopHidden()));

  constructor() {
    this.query?.addEventListener('change', (event) => {
      this.compact.set(event.matches);
      this.drawerOpen.set(false);
    });
  }

  toggle(): void {
    if (this.compact()) this.drawerOpen.update((open) => !open);
    else this.desktopHidden.update((hidden) => !hidden);
  }

  close(): void {
    this.drawerOpen.set(false);
  }
}
