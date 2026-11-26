import { Routes } from '@angular/router';
import { HabituApi } from './core/habitu-api';
import { HABITU_SESSION, IamSession } from './core/session';
import { habituRoutes } from './habitu.routes';
import {
  AcceptInvitationComponent,
  AppShellComponent,
  ForgotPasswordComponent,
  LegalComponent,
  LoginComponent,
  RegisterComponent,
  ResetPasswordComponent,
  VerifyEmailComponent,
  authGuard,
} from './features/auth/auth.components';
import { AccountSettingsComponent } from './features/account/account.components';

/** Identidad propia (ADR 0002): acceso, registro y recuperación contra la API de esta aplicación. */
export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  { path: 'register', component: RegisterComponent },
  { path: 'verify-email', component: VerifyEmailComponent },
  { path: 'forgot-password', component: ForgotPasswordComponent },
  { path: 'reset-password', component: ResetPasswordComponent },
  { path: 'legal', component: LegalComponent },
  {
    path: '',
    component: AppShellComponent,
    canActivate: [authGuard],
    providers: [{ provide: HABITU_SESSION, useExisting: IamSession }, HabituApi],
    children: [{ path: 'accept-invitation', component: AcceptInvitationComponent }, { path: 'ajustes', pathMatch: 'full', component: AccountSettingsComponent }, ...habituRoutes()],
  },
  { path: '**', redirectTo: '' },
];
