import { Injectable, inject } from '@angular/core';
import { IamSession } from './session';

export interface Preferences {
  locale: string | null;
  theme: string | null;
  uiScale: string | null;
  navPosition: string | null;
}

export interface Member {
  userId: string;
  email: string;
  displayName: string;
  role: 'admin' | 'user' | 'viewer';
  isTitular: boolean;
  joinedAt: string;
}

export interface PendingInvitation {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
}

export interface MfaStatus {
  enabled: boolean;
  recoveryCodesLeft: number;
}

export interface ActivityEntry {
  type: string;
  at: string;
  device: string | null;
}

const json = (body: unknown) => JSON.stringify(body);

/** Cuenta del usuario: perfil, preferencias, contraseña, miembros e invitaciones. Todas las llamadas llevan el token de acceso. */
@Injectable({ providedIn: 'root' })
export class AccountApi {
  private readonly session = inject(IamSession);

  getPreferences = () => this.session.request<Preferences>('/auth/preferences', { auth: true });
  savePreferences = (preferences: Partial<Preferences>) => this.session.request<Preferences>('/auth/preferences', { method: 'PUT', auth: true, body: json(preferences) });
  updateProfile = (displayName: string) => this.session.request('/auth/profile', { method: 'PATCH', auth: true, body: json({ displayName }) });
  changePassword = (currentPassword: string, newPassword: string) =>
    this.session.request<void>('/auth/change-password', { method: 'POST', auth: true, body: json({ currentPassword, newPassword }) });
  acceptInvitation = (token: string) => this.session.request<{ accountId: string }>('/auth/invitations/accept', { method: 'POST', auth: true, body: json({ token }) });

  mfaStatus = () => this.session.request<MfaStatus>('/auth/mfa', { auth: true });
  mfaSetup = (password: string) => this.session.request<{ secret: string; otpauthUrl: string }>('/auth/mfa/setup', { method: 'POST', auth: true, body: json({ password }) });
  mfaEnable = (code: string) => this.session.request<{ recoveryCodes: string[] }>('/auth/mfa/enable', { method: 'POST', auth: true, body: json({ code }) });
  mfaDisable = (password: string, code: string) => this.session.request('/auth/mfa/disable', { method: 'POST', auth: true, body: json({ password, code }) });

  activity = () => this.session.request<ActivityEntry[]>('/auth/activity', { auth: true });
  exportData = () => this.session.request<unknown>('/auth/export', { auth: true });
  deleteAccount = (password: string) => this.session.request<{ purgeAfter: string }>('/auth/delete-account', { method: 'POST', auth: true, body: json({ password }) });
  leaveAccount = (accountId: string) => this.session.request(`/accounts/${accountId}/leave`, { method: 'POST', auth: true });

  listMembers = (accountId: string) => this.session.request<Member[]>(`/accounts/${accountId}/members`, { auth: true });
  renameAccount = (accountId: string, name: string) => this.session.request(`/accounts/${accountId}`, { method: 'PATCH', auth: true, body: json({ name }) });
  changeRole = (accountId: string, userId: string, role: Member['role'], password: string) =>
    this.session.request(`/accounts/${accountId}/members/${userId}`, { method: 'PUT', auth: true, body: json({ role, password }) });
  removeMember = (accountId: string, userId: string, password: string) =>
    this.session.request(`/accounts/${accountId}/members/${userId}`, { method: 'DELETE', auth: true, body: json({ password }) });
  listInvitations = (accountId: string) => this.session.request<PendingInvitation[]>(`/accounts/${accountId}/invitations`, { auth: true });
  invite = (accountId: string, email: string) => this.session.request(`/accounts/${accountId}/invitations`, { method: 'POST', auth: true, body: json({ email }) });
  revokeInvitation = (accountId: string, invitationId: string) => this.session.request(`/accounts/${accountId}/invitations/${invitationId}`, { method: 'DELETE', auth: true });
}
