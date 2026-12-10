import type { Route } from '@angular/router';
import { ownerGuard } from './core/owner';

export function habituRoutes(): Route[] {
  return [
    {
      path: '',
      loadComponent: () => import('./features/growth/layout.component').then((m) => m.LayoutComponent),
      children: [
        { path: '', pathMatch: 'full', loadComponent: () => import('./features/growth/areas.component').then((m) => m.AreasComponent) },
        { path: 'areas/:areaId', loadComponent: () => import('./features/growth/area-detail.component').then((m) => m.AreaDetailComponent) },
        { path: 'goals', loadComponent: () => import('./features/growth/goals.component').then((m) => m.GoalsComponent) },
        { path: 'week', loadComponent: () => import('./features/growth/week.component').then((m) => m.WeekComponent) },
        { path: 'habits', loadComponent: () => import('./features/growth/habits.component').then((m) => m.HabitsComponent) },
        { path: 'journal', loadComponent: () => import('./features/growth/journal.component').then((m) => m.JournalComponent) },
        { path: 'wins', loadComponent: () => import('./features/growth/wins.component').then((m) => m.WinsComponent) },
        { path: 'ranking', loadComponent: () => import('./features/growth/ranking.component').then((m) => m.RankingComponent) },
        {
          path: 'ajustes/manual-api',
          canActivate: [ownerGuard],
          children: [
            { path: '', pathMatch: 'full', loadComponent: () => import('./features/settings/settings.component').then((m) => m.SettingsComponent) },
            { path: 'api-manual', loadComponent: () => import('./features/settings/api-manual.component').then((m) => m.ApiManualComponent) },
          ],
        },
      ],
    },
  ];
}
