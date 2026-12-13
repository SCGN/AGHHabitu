import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, take } from 'rxjs';
import { IamSession } from './core/session';

/** Raíz de la aplicación: las rutas de acceso y las privadas cuelgan de app.routes.ts. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<router-outlet />',
})
export class App {
  constructor() {
    const session = inject(IamSession);
    const router = inject(Router);
    effect(() => {
      if (session.hostLogouts() > 0) void router.navigate(['/login']);
    });
    router.events
      .pipe(filter((event) => event instanceof NavigationEnd), take(1))
      .subscribe(() => requestAnimationFrame(() => requestAnimationFrame(() => session.announceReady())));
  }
}
