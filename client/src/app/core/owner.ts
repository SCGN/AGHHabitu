import { inject } from '@angular/core';
import type { CanActivateFn } from '@angular/router';
import type { GradualSession } from './platform-contracts';
import { HABITU_SESSION } from './session';

/** ¿Es la sesión la del propietario de la organización? El servidor lo impone igualmente: aquí solo se decide qué se muestra. */
export const isOwner = (session: Pick<GradualSession, 'role'>): boolean => session.role === 'owner';

export const injectIsOwner = (): (() => boolean) => {
  const session = inject(HABITU_SESSION);
  return () => isOwner(session);
};

/** Guarda de las rutas de Ajustes: solo el propietario. */
export const ownerGuard: CanActivateFn = () => isOwner(inject(HABITU_SESSION));
