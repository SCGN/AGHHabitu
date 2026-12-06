import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AccountApi, type ActivityEntry, type Member, type MfaStatus, type PendingInvitation } from '../../core/account-api';
import { NAV_POSITIONS, PreferencesService, THEMES, UI_SCALES } from '../../core/preferences.service';
import { AuthError, IamSession } from '../../core/session';
import { passwordsMatch, passwordValidators } from '../auth/auth.components';

type Tab = 'profile' | 'appearance' | 'security' | 'account' | 'privacy';

const EVENT_NAMES: Record<string, string> = {
  login: 'Inicio de sesión',
  login_failed: 'Intento de acceso fallido',
  logout: 'Cierre de sesión',
  register: 'Registro',
  email_verified: 'Correo confirmado',
  password_changed: 'Contraseña cambiada',
  password_reset: 'Contraseña restablecida',
  mfa_enabled: 'Verificación en dos pasos activada',
  mfa_disabled: 'Verificación en dos pasos desactivada',
  mfa_failed: 'Código de segundo factor incorrecto',
  member_left: 'Salida de una cuenta',
  user_deletion_requested: 'Baja solicitada',
  user_deletion_cancelled: 'Baja cancelada',
};

const ROLE_NAMES: Record<Member['role'], string> = { admin: 'Administrador', user: 'Usuario', viewer: 'Observador' };

const message = (error: unknown, fallback: string) => (error instanceof AuthError ? error.message : fallback);

@Component({
  selector: 'fd-account-settings',
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Ajustes</h1>
    <div class="tabs" role="tablist" aria-label="Secciones de ajustes" (keydown)="tabKey($event)">
      @for (item of tabs(); track item.id) {
        <button role="tab" type="button" class="btn" [id]="'tab-' + item.id" [attr.aria-selected]="tab() === item.id" [attr.aria-controls]="'panel-' + item.id" [attr.tabindex]="tab() === item.id ? 0 : -1" (click)="tab.set(item.id)">{{ item.label }}</button>
      }
    </div>

    <section class="card stack" role="tabpanel" [id]="'panel-' + tab()" [attr.aria-labelledby]="'tab-' + tab()">
      @switch (tab()) {
        @case ('profile') {
          <form [formGroup]="profileForm" (ngSubmit)="saveProfile()" class="stack">
            <label class="field">Nombre<input formControlName="displayName" autocomplete="name" /></label>
            <label class="field">Correo electrónico<input [value]="session.user.email" readonly aria-readonly="true" /></label>
            <button class="btn primary" type="submit" [disabled]="profileForm.invalid || busy()">Guardar</button>
          </form>
        }
        @case ('appearance') {
          <label class="field">Tema
            <select id="theme" (change)="setPref('theme', $any($event.target).value)">
              @for (theme of themes; track theme.id) { <option [value]="theme.id" [selected]="(preferences.prefs().theme ?? 'system') === theme.id">{{ theme.name }}</option> }
            </select>
          </label>
          <label class="field">Tamaño de la interfaz
            <select id="scale" (change)="setPref('uiScale', $any($event.target).value)">
              @for (scale of scales; track scale.id) { <option [value]="scale.id" [selected]="(preferences.prefs().uiScale ?? 'normal') === scale.id">{{ scale.name }}</option> }
            </select>
          </label>
          <label class="field">Posición del menú lateral
            <select id="nav" (change)="setPref('navPosition', $any($event.target).value)">
              @for (position of positions; track position.id) { <option [value]="position.id" [selected]="(preferences.prefs().navPosition ?? 'left') === position.id">{{ position.name }}</option> }
            </select>
          </label>
        }
        @case ('security') {
          <form [formGroup]="passwordForm" (ngSubmit)="changePassword()" class="stack">
            <h2>Cambiar contraseña</h2>
            <label class="field">Contraseña actual<input type="password" formControlName="current" autocomplete="current-password" /></label>
            <label class="field">Nueva contraseña (de 12 a 128 caracteres)<input type="password" formControlName="next" autocomplete="new-password" /></label>
            <label class="field">Repite la nueva contraseña<input type="password" formControlName="confirm" autocomplete="new-password" /></label>
            @if (passwordForm.errors?.['mismatch'] && passwordForm.controls.confirm.dirty) { <p class="error" role="alert">Las contraseñas no coinciden</p> }
            <p class="muted">Al cambiarla se cierran todas tus sesiones.</p>
            <button class="btn primary" type="submit" [disabled]="passwordForm.invalid || busy()">Cambiar contraseña</button>
          </form>

          <h2>Verificación en dos pasos</h2>
          @if (mfa()?.enabled) {
            <p>Activada. Códigos de recuperación sin usar: <strong>{{ mfa()?.recoveryCodesLeft }}</strong>.</p>
            <form [formGroup]="mfaDisableForm" (ngSubmit)="disableMfa()" class="stack">
              <label class="field">Contraseña<input type="password" formControlName="password" autocomplete="current-password" /></label>
              <label class="field">Código de tu app (o de recuperación)<input formControlName="code" autocomplete="one-time-code" /></label>
              <button class="btn danger" type="submit" [disabled]="mfaDisableForm.invalid || busy()">Desactivar</button>
            </form>
          } @else if (mfaSetup(); as setup) {
            <p>Añade esta clave a tu aplicación de autenticación (Google Authenticator, Aegis, 1Password…) y escribe el código que genera.</p>
            <p><code class="secret">{{ setup.secret }}</code></p>
            <p class="muted">Dirección otpauth (para apps que la aceptan): {{ setup.otpauthUrl }}</p>
            <form [formGroup]="mfaCodeForm" (ngSubmit)="enableMfa()" class="stack">
              <label class="field">Código de 6 dígitos<input formControlName="code" inputmode="numeric" maxlength="6" autocomplete="one-time-code" /></label>
              <button class="btn primary" type="submit" [disabled]="mfaCodeForm.invalid || busy()">Activar</button>
            </form>
          } @else {
            <form [formGroup]="mfaStartForm" (ngSubmit)="startMfa()" class="stack">
              <p class="muted">Pide un código de tu aplicación además de la contraseña al iniciar sesión.</p>
              <label class="field">Contraseña<input type="password" formControlName="password" autocomplete="current-password" /></label>
              <button class="btn primary" type="submit" [disabled]="mfaStartForm.invalid || busy()">Configurar</button>
            </form>
          }
          @if (recoveryCodes(); as codes) {
            <div class="card" role="status">
              <strong>Guarda estos códigos de recuperación.</strong> Cada uno sirve una vez si pierdes tu aplicación y no se volverán a mostrar.
              <ul>@for (code of codes; track code) { <li><code>{{ code }}</code></li> }</ul>
            </div>
          }
        }
        @case ('account') {
          <h2>{{ session.activeAccount()?.name }}</h2>
          <div class="table-wrap"><table>
            <thead><tr><th>Miembro</th><th>Rol</th>@if (isAdmin()) { <th></th> }</tr></thead>
            <tbody>
              @for (member of members(); track member.userId) {
                <tr>
                  <td>{{ member.displayName || member.email }}<br /><span class="muted">{{ member.email }}</span> @if (member.isTitular) { <span class="tag">Titular</span> }</td>
                  <td>
                    @if (isAdmin() && !member.isTitular && member.userId !== session.user.id) {
                      <select [attr.aria-label]="'Rol de ' + member.email" (change)="changeRole(member, $any($event.target).value)">
                        @for (role of roleOptions; track role) { <option [value]="role" [selected]="member.role === role">{{ roleName(role) }}</option> }
                      </select>
                    } @else { {{ roleName(member.role) }} }
                  </td>
                  @if (isAdmin()) {
                    <td>@if (!member.isTitular && member.userId !== session.user.id) { <button class="btn small danger" type="button" (click)="remove(member)">Quitar</button> }</td>
                  }
                </tr>
              }
            </tbody>
          </table></div>
          @if (isAdmin()) {
            <form [formGroup]="inviteForm" (ngSubmit)="invite()" class="row">
              <label class="field">Invitar por correo (solo lectura)<input type="email" formControlName="email" /></label>
              <button class="btn primary" type="submit" [disabled]="inviteForm.invalid || busy()">Invitar</button>
            </form>
            @if (invitations().length > 0) {
              <h3>Invitaciones pendientes</h3>
              <ul>
                @for (item of invitations(); track item.id) { <li>{{ item.email }} <button class="btn small" type="button" (click)="revoke(item)">Revocar</button></li> }
              </ul>
            }
          }
        }
        @case ('privacy') {
          <h2>Actividad reciente</h2>
          @if (activity().length === 0) { <p class="muted">Sin actividad registrada.</p> }
          <ul class="activity">
            @for (entry of activity(); track $index) { <li><strong>{{ eventName(entry.type) }}</strong> <span class="muted">{{ entry.at }}{{ entry.device ? ' · ' + entry.device : '' }}</span></li> }
          </ul>
          <h2>Tus datos</h2>
          <button class="btn" type="button" (click)="downloadData()" [disabled]="busy()">Descargar mis datos (JSON)</button>
          @if (canLeave()) {
            <h2>Salir de esta cuenta</h2>
            <p class="muted">Dejarás de tener acceso a sus documentos.</p>
            <button class="btn danger" type="button" (click)="leave()" [disabled]="busy()">Salir de «{{ session.activeAccount()?.name }}»</button>
          }
          <h2>Darme de baja</h2>
          <p class="muted">Se bloquea tu acceso y tus cuentas pasan a la papelera. Si inicias sesión en los próximos 14 días se deshace; después se borra todo de forma definitiva.</p>
          <button class="btn danger" type="button" (click)="deleteMe()" [disabled]="busy()">Darme de baja</button>
        }
      }
      @if (error(); as text) { <p class="error" role="alert">{{ text }}</p> }
      @if (notice(); as text) { <p class="info" role="status">{{ text }}</p> }
    </section>
  `,
})
export class AccountSettingsComponent implements OnInit {
  protected readonly session = inject(IamSession);
  protected readonly preferences = inject(PreferencesService);
  private readonly api = inject(AccountApi);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly themes = THEMES;
  protected readonly scales = UI_SCALES;
  protected readonly positions = NAV_POSITIONS;
  protected readonly roleOptions: Member['role'][] = ['admin', 'user', 'viewer'];
  protected readonly tab = signal<Tab>('profile');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly members = signal<Member[]>([]);
  protected readonly invitations = signal<PendingInvitation[]>([]);
  protected readonly isAdmin = computed(() => this.session.activeAccount()?.role === 'admin');
  protected readonly mfa = signal<MfaStatus | null>(null);
  protected readonly mfaSetup = signal<{ secret: string; otpauthUrl: string } | null>(null);
  protected readonly recoveryCodes = signal<string[] | null>(null);
  protected readonly activity = signal<ActivityEntry[]>([]);
  protected readonly canLeave = computed(() => this.members().some((m) => m.userId === this.session.user.id && !m.isTitular));
  protected readonly eventName = (type: string) => EVENT_NAMES[type] ?? type;
  protected readonly tabs = computed<{ id: Tab; label: string }[]>(() => [
    { id: 'profile', label: 'Perfil' },
    { id: 'appearance', label: 'Apariencia' },
    { id: 'security', label: 'Seguridad' },
    { id: 'account', label: 'Cuenta y miembros' },
    { id: 'privacy', label: 'Privacidad' },
  ]);

  protected readonly profileForm = this.fb.group({ displayName: [this.session.user.fullName ?? '', Validators.maxLength(100)] });
  protected readonly passwordForm = this.fb.group({ current: ['', Validators.required], next: ['', passwordValidators], confirm: ['', Validators.required] }, { validators: passwordsMatch('next', 'confirm') });
  protected readonly mfaStartForm = this.fb.group({ password: ['', Validators.required] });
  protected readonly mfaCodeForm = this.fb.group({ code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]] });
  protected readonly mfaDisableForm = this.fb.group({ password: ['', Validators.required], code: ['', Validators.required] });
  protected readonly inviteForm = this.fb.group({ email: ['', [Validators.required, Validators.email]] });

  protected readonly roleName = (role: Member['role']) => ROLE_NAMES[role];

  ngOnInit(): void {
    void this.loadAccount();
    void this.api.activity().then((entries) => this.activity.set(entries)).catch(() => this.activity.set([]));
    void this.api.mfaStatus().then((status) => this.mfa.set(status)).catch(() => this.mfa.set(null));
  }

  protected downloadData(): Promise<void> {
    return this.attempt(async () => {
      const blob = new Blob([JSON.stringify(await this.api.exportData(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'aghhabitu-mis-datos.json';
      link.click();
      URL.revokeObjectURL(url);
    }, 'No se han podido descargar los datos', 'Datos descargados');
  }

  protected async leave(): Promise<void> {
    if (!window.confirm('¿Salir de esta cuenta? Perderás el acceso a sus documentos.')) return;
    await this.attempt(async () => {
      await this.api.leaveAccount(this.session.orgSlug);
      await this.session.logout().catch(() => undefined);
      await this.router.navigate(['/login']);
    }, 'No se ha podido salir de la cuenta');
  }

  protected async deleteMe(): Promise<void> {
    const password = this.askPassword();
    if (!password) return;
    await this.attempt(async () => {
      await this.api.deleteAccount(password);
      await this.session.logout().catch(() => undefined);
      await this.router.navigate(['/login']);
    }, 'No se ha podido tramitar la baja');
  }

  protected startMfa(): Promise<void> {
    return this.attempt(async () => {
      this.mfaSetup.set(await this.api.mfaSetup(this.mfaStartForm.getRawValue().password));
      this.mfaStartForm.reset();
    }, 'No se ha podido iniciar la configuración');
  }

  protected enableMfa(): Promise<void> {
    return this.attempt(async () => {
      this.recoveryCodes.set((await this.api.mfaEnable(this.mfaCodeForm.getRawValue().code)).recoveryCodes);
      this.mfaSetup.set(null);
      this.mfaCodeForm.reset();
      this.mfa.set(await this.api.mfaStatus());
    }, 'El código no es correcto', 'Verificación en dos pasos activada');
  }

  protected disableMfa(): Promise<void> {
    return this.attempt(async () => {
      const { password, code } = this.mfaDisableForm.getRawValue();
      await this.api.mfaDisable(password, code);
      this.recoveryCodes.set(null);
      this.mfaDisableForm.reset();
      this.mfa.set(await this.api.mfaStatus());
    }, 'No se ha podido desactivar', 'Verificación en dos pasos desactivada');
  }

  /** Teclado de las pestañas (patrón ARIA): flechas, Inicio y Fin. */
  protected tabKey(event: KeyboardEvent): void {
    const ids = this.tabs().map((t) => t.id);
    const index = ids.indexOf(this.tab());
    const next = event.key === 'ArrowRight' ? index + 1 : event.key === 'ArrowLeft' ? index - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? ids.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    const target = ids[(next + ids.length) % ids.length]!;
    this.tab.set(target);
    queueMicrotask(() => document.getElementById(`tab-${target}`)?.focus());
  }

  private async attempt(action: () => Promise<void>, fallback: string, done?: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    try {
      await action();
      if (done) this.notice.set(done);
    } catch (error) {
      this.error.set(message(error, fallback));
    } finally {
      this.busy.set(false);
    }
  }

  private async loadAccount(): Promise<void> {
    const accountId = this.session.orgSlug;
    try {
      this.members.set(await this.api.listMembers(accountId));
      if (this.isAdmin()) this.invitations.set(await this.api.listInvitations(accountId));
    } catch {
      this.members.set([]);
    }
  }

  protected setPref(key: 'theme' | 'uiScale' | 'navPosition', value: string): Promise<void> {
    return this.attempt(() => this.preferences.update({ [key]: value }), 'No se han podido guardar las preferencias', 'Preferencias guardadas');
  }

  protected saveProfile(): Promise<void> {
    return this.attempt(async () => {
      await this.api.updateProfile(this.profileForm.getRawValue().displayName);
      await this.session.reloadProfile();
    }, 'No se ha podido guardar el perfil', 'Perfil guardado');
  }

  protected changePassword(): Promise<void> {
    return this.attempt(async () => {
      const { current, next } = this.passwordForm.getRawValue();
      await this.api.changePassword(current, next);
      await this.session.logout().catch(() => undefined);
      await this.router.navigate(['/login']);
    }, 'No se ha podido cambiar la contraseña');
  }

  /** Cambiar roles o expulsar exige la contraseña del administrador (reautenticación). */
  private askPassword(): string | null {
    return window.prompt('Confirma tu contraseña para continuar');
  }

  protected async changeRole(member: Member, role: Member['role']): Promise<void> {
    const password = this.askPassword();
    if (!password) return this.loadAccount();
    await this.attempt(async () => {
      await this.api.changeRole(this.session.orgSlug, member.userId, role, password);
      await this.loadAccount();
    }, 'No se ha podido cambiar el rol', 'Rol actualizado');
    await this.loadAccount();
  }

  protected async remove(member: Member): Promise<void> {
    const password = this.askPassword();
    if (!password) return;
    await this.attempt(async () => {
      await this.api.removeMember(this.session.orgSlug, member.userId, password);
      await this.loadAccount();
    }, 'No se ha podido quitar al miembro', 'Miembro quitado');
  }

  protected invite(): Promise<void> {
    return this.attempt(async () => {
      await this.api.invite(this.session.orgSlug, this.inviteForm.getRawValue().email);
      this.inviteForm.reset();
      await this.loadAccount();
    }, 'No se ha podido enviar la invitación', 'Invitación enviada');
  }

  protected revoke(item: PendingInvitation): Promise<void> {
    return this.attempt(async () => {
      await this.api.revokeInvitation(this.session.orgSlug, item.id);
      await this.loadAccount();
    }, 'No se ha podido revocar la invitación');
  }
}
