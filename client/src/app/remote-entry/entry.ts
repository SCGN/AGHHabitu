import type { Route } from '@angular/router';
import type { GradualSession } from '../core/platform-contracts';
import { HabituApi } from '../core/habitu-api';
import { ownerGuard } from '../core/owner';
import { HABITU_SESSION } from '../core/session';
import { ApiManualComponent } from '../features/settings/api-manual.component';
import { SettingsComponent } from '../features/settings/settings.component';
import { AreaDetailComponent } from '../features/growth/area-detail.component';
import { AreasComponent } from '../features/growth/areas.component';
import { GoalsComponent } from '../features/growth/goals.component';
import { HabitsComponent } from '../features/growth/habits.component';
import { JournalComponent } from '../features/growth/journal.component';
import { LayoutComponent } from '../features/growth/layout.component';
import { RankingComponent } from '../features/growth/ranking.component';
import { WeekComponent } from '../features/growth/week.component';
import { WinsComponent } from '../features/growth/wins.component';

/** Rutas propias de GradualHQ Habitu (las mismas en modo embebido y autónomo). */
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
          path: 'settings',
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

/**
 * Contrato con el host (Native Federation, `./Routes`): recibe la sesión ya resuelta y devuelve las rutas que GradualHQ
 * monta en su body. La app no pide login: hereda el del host a través de un token acotado (aud = gradualhq-habitu).
 */
export function createRoutes(session: GradualSession): Route[] {
  return [{ path: '', providers: [{ provide: HABITU_SESSION, useValue: session }, HabituApi], children: habituRoutes() }];
}
