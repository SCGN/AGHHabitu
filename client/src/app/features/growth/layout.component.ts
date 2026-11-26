import { ChangeDetectionStrategy, Component } from '@angular/core';
import { injectIsOwner } from '../../core/owner';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

/** Navegación de la sección Crecimiento. Los enlaces son relativos: funcionan igual dentro de GradualHQ y como app autónoma. */
@Component({
  selector: 'fh-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="tabs" aria-label="Crecimiento">
      <a routerLink="." routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">Áreas</a>
      <a routerLink="goals" routerLinkActive="active">Objetivos</a>
      <a routerLink="week" routerLinkActive="active">Semana</a>
      <a routerLink="habits" routerLinkActive="active">Hábitos</a>
      <a routerLink="journal" routerLinkActive="active">Diario</a>
      <a routerLink="wins" routerLinkActive="active">Logros</a>
      <a routerLink="ranking" routerLinkActive="active">Ranking</a>
      @if (owner()) { <a routerLink="ajustes/manual-api" routerLinkActive="active">Manual de la API</a> }
    </nav>
    <router-outlet />
  `,
  styles: `
    .tabs { display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 16px; border-bottom: 1px solid var(--border); }
    .tabs a { padding: 8px 14px; color: var(--text); border-bottom: 2px solid transparent; }
    .tabs a.active { border-bottom-color: var(--primary); font-weight: 600; text-decoration: none; }
  `,
})
export class LayoutComponent {
  protected readonly owner = injectIsOwner();
}
