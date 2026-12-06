import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Marca de las pantallas de acceso: el logo a la izquierda del nombre de la aplicación. */
@Component({
  selector: 'fd-auth-brand',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="auth-brand">
      <img class="auth-brand-logo" src="brand/logo-64.png" srcset="brand/logo-128.png 2x" width="48" height="48" alt="">
      <span class="auth-brand-name">AGHHabitu</span>
    </div>
  `,
})
export class AuthBrandComponent {}
