import type { Route } from '@angular/router';
import { ownerGuard } from './core/owner';
import { ApiManualComponent } from './features/settings/api-manual.component';
import { SettingsComponent } from './features/settings/settings.component';
import { AreaDetailComponent } from './features/growth/area-detail.component';
import { AreasComponent } from './features/growth/areas.component';
import { GoalsComponent } from './features/growth/goals.component';
import { HabitsComponent } from './features/growth/habits.component';
import { JournalComponent } from './features/growth/journal.component';
import { LayoutComponent } from './features/growth/layout.component';
import { RankingComponent } from './features/growth/ranking.component';
import { WeekComponent } from './features/growth/week.component';
import { WinsComponent } from './features/growth/wins.component';

export function habituRoutes(): Route[] {
  return [
    {
      path: '',
      component: LayoutComponent,
      children: [
        { path: '', pathMatch: 'full', component: AreasComponent },
        { path: 'areas/:areaId', component: AreaDetailComponent },
        { path: 'goals', component: GoalsComponent },
        { path: 'week', component: WeekComponent },
        { path: 'habits', component: HabitsComponent },
        { path: 'journal', component: JournalComponent },
        { path: 'wins', component: WinsComponent },
        { path: 'ranking', component: RankingComponent },
        {
          path: 'ajustes/manual-api',
          canActivate: [ownerGuard],
          children: [
            { path: '', pathMatch: 'full', component: SettingsComponent },
            { path: 'api-manual', component: ApiManualComponent },
          ],
        },
      ],
    },
  ];
}
