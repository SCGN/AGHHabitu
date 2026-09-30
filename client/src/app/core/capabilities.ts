import { inject } from '@angular/core';
import { sessionCan } from '@gradualhq/contracts/schemas';
import { HABITU_SESSION } from './session';

/** ¿Permite el rol del usuario esta acción? El servidor lo impone igualmente: aquí solo se ocultan los controles. */
export function injectCan(): (capability: string) => boolean {
  const session = inject(HABITU_SESSION);
  return (capability) => sessionCan(session, capability);
}
