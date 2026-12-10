import { Injectable, inject } from '@angular/core';
import { IamSession } from '../session';
import { readCached, removeCached, writeCached } from './cache-storage';

/**
 * Caché de lo último que el servidor devolvió para esta persona y esta cuenta (stale-while-revalidate): al abrir una pantalla
 * se muestra al instante lo guardado y, cuando llega la respuesta, se sustituye y se vuelve a guardar. Nunca se mezcla entre
 * personas ni cuentas (la clave las incluye) y se borra entera al cerrar sesión.
 */
@Injectable({ providedIn: 'root' })
export class DataCache {
  private readonly session = inject(IamSession);

  private scope(): string | null {
    const userId = this.session.profile()?.id;
    return userId ? `${userId}.${this.session.orgSlug}` : null;
  }

  /**
   * Entrega `apply(valor, true)` con lo guardado (si hay) y después `apply(valor, false)` con lo recién pedido.
   * Si la petición falla y había algo guardado, se conserva lo mostrado; si no, el error sube a quien llama.
   */
  async swr<T>(resource: string, fetch: () => Promise<T>, apply: (value: T, stale: boolean) => void): Promise<void> {
    const scope = this.scope();
    const cached = scope ? readCached<T>(scope, resource) : null;
    if (cached !== null) apply(cached, true);
    try {
      const fresh = await fetch();
      if (scope) writeCached(scope, resource, fresh);
      apply(fresh, false);
    } catch (error) {
      if (cached === null) throw error;
    }
  }

  /** Tras una escritura que cambia el recurso: la próxima apertura no enseñará lo anterior. */
  invalidate(resource: string): void {
    const scope = this.scope();
    if (scope) removeCached(scope, resource);
  }
}
