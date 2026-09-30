import { WritableSignal } from '@angular/core';
import { ApiError } from './habitu-api';

/** Ejecuta una acción mostrando el error del servidor (o uno genérico) en la señal indicada, sin lanzar. */
export function guarded(error: WritableSignal<string | null>) {
  return async (action: () => Promise<void>, fallback = 'No se pudo completar la operación'): Promise<boolean> => {
    error.set(null);
    try {
      await action();
      return true;
    } catch (caught) {
      error.set(caught instanceof ApiError ? caught.message : fallback);
      return false;
    }
  };
}
