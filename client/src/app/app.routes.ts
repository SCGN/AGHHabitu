import { Routes } from '@angular/router';
import { HabituApi } from './core/habitu-api';
import { HABITU_SESSION, StandaloneSession } from './core/session';
import { ForgotPasswordComponent, LoginComponent, RegisterComponent, StandaloneShellComponent, standaloneGuard } from './features/standalone/standalone.components';
import { habituRoutes } from './remote-entry/entry';

/** Modo autónomo: login, registro y recuperación PROPIOS, validados contra la API de GradualHQ (no hay usuarios locales). */
export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  { path: 'register', component: RegisterComponent },
  { path: 'forgot-password', component: ForgotPasswordComponent },
  {
    path: '',
    component: StandaloneShellComponent,
    canActivate: [standaloneGuard],
    providers: [{ provide: HABITU_SESSION, useExisting: StandaloneSession }, HabituApi],
    children: habituRoutes(),
  },
  { path: '**', redirectTo: '' },
];
