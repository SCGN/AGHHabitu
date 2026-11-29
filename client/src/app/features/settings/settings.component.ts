import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectIsOwner } from '../../core/owner';
import { FailoverStatusComponent } from './failover-status.component';

/** Ajustes de la app. Hoy solo contiene el manual de la API, visible únicamente para el propietario de la organización. */
@Component({
  selector: 'fh-settings',
  imports: [FailoverStatusComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Ajustes</h1>
    <ul class="sections">
      @if (owner()) {
        <li class="card">
          <h2>Manual de la API</h2>
          <p class="muted">Guía para programadores que conectan otras aplicaciones con Habitu: autenticación, rutas, ejemplos y errores.</p>
          <a class="btn primary" routerLink="api-manual">Abrir el manual</a>
        </li>
        <li><fh-failover-status /></li>
      } @else {
        <li class="muted">No hay ajustes disponibles para tu rol.</li>
      }
    </ul>
  `,
  styles: `.sections { list-style: none; padding: 0; display: grid; gap: var(--gap); grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); }`,
})
export class SettingsComponent {
  protected readonly owner = injectIsOwner();
}
