import { AppVersionLabel } from '../../core/app-version';
import { ChangeDetectionStrategy, Component, ElementRef, HostListener, inject, input, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, CanActivateFn, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AccountApi } from '../../core/account-api';
import { NavState } from '../../core/nav-state';
import { AvatarComponent } from '../../core/ui/avatar.component';
import { IconComponent } from '../../core/ui/icon.component';
import { NavIconComponent } from '../../core/ui/nav-icon.component';
import { PreferencesService } from '../../core/preferences.service';
import { GoogleSignIn } from '../../core/google-signin';
import { AuthError, IamSession } from '../../core/session';
import { AuthBrandComponent } from './auth-brand.component';

const message = (error: unknown, fallback: string) => (error instanceof AuthError ? error.message : fallback);

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;
export const passwordValidators = [Validators.required, Validators.minLength(PASSWORD_MIN_LENGTH), Validators.maxLength(PASSWORD_MAX_LENGTH)];

/** La confirmación debe coincidir con la contraseña nueva (error `mismatch` en el grupo). */
export const passwordsMatch = (first: string, second: string) => (group: AbstractControl): ValidationErrors | null =>
  group.get(first)?.value === group.get(second)?.value ? null : { mismatch: true };

/** Rutas privadas: sin sesión se va al login conservando a dónde se quería ir. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const session = inject(IamSession);
  const router = inject(Router);
  if (!session.restored()) await session.restore();
  return session.isAuthenticated() ? true : router.createUrlTree(['/login'], { queryParams: { redirect: state.url } });
};

/** Evita redirecciones abiertas: solo se admiten rutas internas. */
export const safeRedirect = (value: string | null | undefined): string => (value && value.startsWith('/') && !value.startsWith('//') ? value : '/');

/** Estado de envío compartido por los formularios: ocupado, error y ejecución con mensaje de reserva. */
abstract class FormPage {
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async run(action: () => Promise<void>, fallback: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (error) {
      this.error.set(message(error, fallback));
    } finally {
      this.busy.set(false);
    }
  }
}

@Component({
  selector: 'fd-app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, AppVersionLabel, IconComponent, NavIconComponent, AvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="skip-link" href="#main">Saltar al contenido</a>
    @if (!session.embedded) {
      <header class="shell-header">
        <button class="btn small" type="button" aria-label="Mostrar u ocultar el menú lateral" [attr.aria-expanded]="nav.open()" aria-controls="side-nav" (click)="nav.toggle()"><gh-icon name="menu" /></button>
        <strong class="brand"><img class="brand-logo" src="brand/logo-64.png" srcset="brand/logo-128.png 2x" width="28" height="28" alt="">AGHHabitu</strong>
        @if (session.accounts().length > 1) {
          <label class="org-select"><span class="sr-only">Cuenta activa</span>
            <select (change)="switchAccount($any($event.target).value)">
              @for (account of session.accounts(); track account.id) { <option [value]="account.id" [selected]="account.id === session.orgSlug">{{ account.name }}</option> }
            </select>
          </label>
        }
        <div class="user">
          <button #trigger class="btn user-trigger" type="button" aria-haspopup="menu" [attr.aria-expanded]="menuOpen()" aria-controls="user-menu" (click)="toggleMenu()" (keydown)="triggerKey($event)">
            <gh-avatar [src]="session.user.avatarUrl" [name]="session.user.fullName || session.user.email" [size]="36" /><span class="user-name">{{ session.user.fullName || session.user.email }}</span>
          </button>
          @if (menuOpen()) {
            <div id="user-menu" class="menu card" role="menu" aria-label="Menú de usuario" (keydown)="menuKey($event)">
              <div class="menu-info"><strong>{{ session.user.fullName }}</strong><span class="muted">{{ session.user.email }}</span></div>
              <a role="menuitem" routerLink="/ajustes" (click)="closeMenu(false)">Ajustes</a>
              <a role="menuitem" [href]="session.hostProfileUrl" target="_blank" rel="noopener" (click)="closeMenu(false)">Cambiar foto en GradualHQ</a>
              <button role="menuitem" type="button" (click)="logout()">Cerrar sesión</button>
            </div>
          }
        </div>
      </header>
    }
    <div class="shell-body" [attr.data-nav]="preferences.prefs().navPosition ?? 'left'" [attr.data-collapsed]="nav.desktopHidden()" [attr.data-nav-open]="nav.drawerOpen()">
      <div class="nav-backdrop" (click)="nav.close()"></div>
      @if (!session.embedded) {
        <nav id="side-nav" class="sidebar" aria-label="Principal">
          <ul>
            <li><a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }"><gh-nav-icon class="nav-icon" name="projects" /><span>Proyectos</span></a></li>
            <li><a routerLink="/ajustes" routerLinkActive="active"><gh-nav-icon class="nav-icon" name="settings" /><span>Ajustes</span></a></li>
            @if (session.role === 'owner') { <li><a routerLink="/ajustes/manual-api" routerLinkActive="active"><gh-nav-icon class="nav-icon" name="manual" /><span>Manual de la API</span></a></li> }
          </ul>
        </nav>
      }
      <main id="main" class="content" tabindex="-1">
        @for (account of [session.orgSlug]; track account) { <router-outlet /> }
      </main>
    </div>
    @if (!session.embedded) {
      <footer class="legal-footer"><a routerLink="/legal">Privacidad y condiciones</a><app-version /></footer>
    }
  `,
})
export class AppShellComponent {
  protected readonly session = inject(IamSession);
  protected readonly preferences = inject(PreferencesService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  protected readonly menuOpen = signal(false);
  protected readonly nav = inject(NavState);
  private readonly closeNavOnNavigation = this.router.events
    .pipe(takeUntilDestroyed())
    .subscribe((event) => event instanceof NavigationEnd && this.nav.close());

  constructor() {
    void this.preferences.load();
  }

  protected toggleMenu(): void {
    this.menuOpen.update((open) => !open);
    if (this.menuOpen()) queueMicrotask(() => this.items()[0]?.focus());
  }

  protected closeMenu(restoreFocus = true): void {
    this.menuOpen.set(false);
    if (restoreFocus) this.trigger()?.nativeElement.focus();
  }

  private items(): HTMLElement[] {
    return [...this.host.nativeElement.querySelectorAll<HTMLElement>('#user-menu [role=menuitem]')];
  }

  protected triggerKey(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown' && !this.menuOpen()) {
      event.preventDefault();
      this.toggleMenu();
    }
  }

  /** Teclado del menú (patrón ARIA): flechas, Inicio/Fin y Escape devuelven el foco al botón. */
  protected menuKey(event: KeyboardEvent): void {
    const items = this.items();
    const index = items.indexOf(document.activeElement as HTMLElement);
    const move = (to: number) => {
      event.preventDefault();
      items[(to + items.length) % items.length]?.focus();
    };
    if (event.key === 'ArrowDown') move(index + 1);
    else if (event.key === 'ArrowUp') move(index - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(items.length - 1);
    else if (event.key === 'Escape') {
      event.preventDefault();
      this.closeMenu();
    } else if (event.key === 'Tab') this.closeMenu(false);
  }

  @HostListener('document:keydown.escape')
  protected closeDrawerOnEscape(): void {
    this.nav.close();
  }

  @HostListener('document:click', ['$event'])
  protected outside(event: MouseEvent): void {
    if (this.menuOpen() && !(event.target as HTMLElement).closest('.user')) this.menuOpen.set(false);
  }

  protected async switchAccount(accountId: string): Promise<void> {
    await this.session.selectAccount(accountId);
    await this.router.navigateByUrl('/');
  }

  protected async logout(): Promise<void> {
    this.menuOpen.set(false);
    await this.session.logout().catch(() => undefined);
    await this.router.navigate(['/login']);
  }
}

/** «Continuar con Google»: si el servidor no lo tiene configurado, lo dice al pulsarlo. */
@Component({
  selector: 'fd-google-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button class="btn google" type="button" (click)="start()" [disabled]="busy()">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.4 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>
      {{ label() }}
    </button>
    @if (error(); as text) { <p class="error" role="alert">{{ text }}</p> }
  `,
})
export class GoogleButtonComponent extends FormPage {
  readonly label = input('Continuar con Google');
  private readonly session = inject(IamSession);
  private readonly google = inject(GoogleSignIn);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  constructor() {
    super();
    this.google.preload();
  }

  protected async start(): Promise<void> {
    await this.run(async () => {
      const config = await this.google.config();
      if (!config.enabled || !config.clientId) throw new AuthError('El acceso con Google no está configurado todavía', 503, 'GOOGLE_DISABLED');
      await this.session.loginWithGoogle(await this.google.requestCode(config.clientId));
      await this.router.navigateByUrl(safeRedirect(this.route.snapshot.queryParamMap.get('redirect')));
    }, 'No se ha podido iniciar sesión con Google');
  }
}

@Component({
  selector: 'fd-login',
  imports: [AuthBrandComponent, ReactiveFormsModule, RouterLink, GoogleButtonComponent, AppVersionLabel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="auth-page">
      <form class="card auth-card" [formGroup]="form" (ngSubmit)="submit()">
        <fd-auth-brand />
        <h1 class="auth-title">Inicia sesión</h1>
        @if (session.handoffError(); as notice) {
          <p class="error" role="alert">{{ notice }}</p>
          @if (session.embedded) { <button class="btn" type="button" (click)="retryHandoff()" [disabled]="busy()">Reintentar acceso con GradualHQ</button> }
        }
        <label class="field">Correo electrónico<input type="email" formControlName="email" autocomplete="username" /></label>
        <label class="field">Contraseña<input type="password" formControlName="password" autocomplete="current-password" /></label>
        <label class="check"><input type="checkbox" formControlName="remember" /> Recordarme en este dispositivo</label>
        @if (challenge()) {
          <label class="field">Código de verificación (o código de recuperación)<input formControlName="code" autocomplete="one-time-code" inputmode="numeric" /></label>
        }
        @if (error(); as text) { <p class="error" role="alert">{{ text }}</p> }
        <button class="btn primary" type="submit" [disabled]="form.invalid || busy()">{{ challenge() ? 'Verificar' : 'Iniciar sesión' }}</button>
        <p class="divider"><span>o</span></p>
        <fd-google-button />
        <p class="links"><a routerLink="/forgot-password">¿Has olvidado la contraseña?</a><a routerLink="/register">Crear cuenta</a></p>
        <p class="links"><a routerLink="/legal">Privacidad y condiciones</a><app-version /></p>
      </form>
    </main>
  `,
})
export class LoginComponent extends FormPage {
  protected readonly session = inject(IamSession);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
    remember: [true],
    code: [''],
  });
  protected readonly challenge = signal<string | null>(null);

  protected async retryHandoff(): Promise<void> {
    await this.run(async () => {
      if (await this.session.retryHandoff()) await this.router.navigateByUrl(safeRedirect(this.route.snapshot.queryParamMap.get('redirect')));
    }, 'No se ha podido abrir la sesión desde GradualHQ');
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) return;
    await this.run(async () => {
      const { email, password, remember, code } = this.form.getRawValue();
      const challenge = this.challenge();
      if (challenge) await this.session.completeMfa(challenge, code);
      else {
        const pending = await this.session.login(email, password, remember);
        if (pending) {
          this.challenge.set(pending.challenge);
          this.form.controls.code.addValidators(Validators.required);
          this.form.controls.code.updateValueAndValidity();
          return;
        }
      }
      await this.router.navigateByUrl(safeRedirect(this.route.snapshot.queryParamMap.get('redirect')));
    }, 'No se ha podido iniciar sesión');
  }
}

@Component({
  selector: 'fd-register',
  imports: [AuthBrandComponent, ReactiveFormsModule, RouterLink, GoogleButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="auth-page">
      @if (!sent()) {
        <form class="card auth-card" [formGroup]="form" (ngSubmit)="submit()">
          <fd-auth-brand />
          <h1>Crear cuenta</h1>
          <label class="field">Nombre<input formControlName="displayName" autocomplete="name" /></label>
          <label class="field">Correo electrónico<input type="email" formControlName="email" autocomplete="username" /></label>
          <label class="field">Contraseña (de 12 a 128 caracteres)<input type="password" formControlName="password" autocomplete="new-password" /></label>
          <label class="field">Repite la contraseña<input type="password" formControlName="confirm" autocomplete="new-password" /></label>
          @if (form.errors?.['mismatch'] && form.controls.confirm.dirty) { <p class="error" role="alert">Las contraseñas no coinciden</p> }
          <label class="check"><input type="checkbox" formControlName="acceptTerms" /> Acepto las <a routerLink="/legal" target="_blank">condiciones y la política de privacidad</a></label>
          @if (error(); as text) { <p class="error" role="alert">{{ text }}</p> }
          <button class="btn primary" type="submit" [disabled]="form.invalid || busy()">Registrarme</button>
          <p class="divider"><span>o</span></p>
          <fd-google-button label="Registrarme con Google" />
          <p class="links"><a routerLink="/login">Ya tengo cuenta</a></p>
        </form>
      } @else {
        <section class="card auth-card" role="status">
          <fd-auth-brand />
          <h1>Revisa tu correo</h1>
          <p>Si el correo es válido, te hemos enviado un enlace para confirmar tu cuenta. Caduca en 24 horas.</p>
          <p class="links"><a routerLink="/login">Volver</a></p>
        </section>
      }
    </main>
  `,
})
export class RegisterComponent extends FormPage {
  private readonly session = inject(IamSession);
  protected readonly sent = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    displayName: ['', Validators.maxLength(100)],
    email: ['', [Validators.required, Validators.email]],
    password: ['', passwordValidators],
    confirm: ['', Validators.required],
    acceptTerms: [false, Validators.requiredTrue],
  }, { validators: passwordsMatch('password', 'confirm') });

  protected async submit(): Promise<void> {
    if (this.form.invalid) return;
    await this.run(async () => {
      const { displayName, email, password } = this.form.getRawValue();
      await this.session.register({ displayName, email, password });
      this.sent.set(true);
    }, 'No se ha podido crear la cuenta');
  }
}

@Component({
  selector: 'fd-verify-email',
  imports: [AuthBrandComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="auth-page">
      <section class="card auth-card" role="status">
        <fd-auth-brand />
        <h1>Confirmación de correo</h1>
        @if (error(); as text) { <p class="error" role="alert">{{ text }}</p> }
        @else if (done()) { <p class="info">Correo confirmado. Ya puedes iniciar sesión.</p> }
        @else { <p class="muted">Confirmando…</p> }
        <p class="links"><a routerLink="/login">Ir al inicio de sesión</a></p>
      </section>
    </main>
  `,
})
export class VerifyEmailComponent extends FormPage {
  private readonly session = inject(IamSession);
  private readonly route = inject(ActivatedRoute);
  protected readonly done = signal(false);

  constructor() {
    super();
    const token = this.route.snapshot.queryParamMap.get('token');
    if (!token) this.error.set('Falta el enlace de confirmación');
    else void this.run(async () => (await this.session.verifyEmail(token), this.done.set(true)), 'El enlace no es válido o ha caducado');
  }
}

@Component({
  selector: 'fd-forgot-password',
  imports: [AuthBrandComponent, ReactiveFormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="auth-page">
      <form class="card auth-card" [formGroup]="form" (ngSubmit)="submit()">
        <fd-auth-brand />
        <h1>Recuperar contraseña</h1>
        @if (sent()) {
          <p class="info" role="status">Si el correo está registrado, recibirás un enlace para restablecer la contraseña (caduca en 1 hora).</p>
        } @else {
          <label class="field">Correo electrónico<input type="email" formControlName="email" autocomplete="username" /></label>
          @if (error(); as text) { <p class="error" role="alert">{{ text }}</p> }
          <button class="btn primary" type="submit" [disabled]="form.invalid || busy()">Enviar enlace</button>
        }
        <p class="links"><a routerLink="/login">Volver</a></p>
      </form>
    </main>
  `,
})
export class ForgotPasswordComponent extends FormPage {
  private readonly session = inject(IamSession);
  protected readonly sent = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({ email: ['', [Validators.required, Validators.email]] });

  protected async submit(): Promise<void> {
    if (this.form.invalid) return;
    await this.run(async () => (await this.session.forgotPassword(this.form.getRawValue().email), this.sent.set(true)), 'No se ha podido enviar el enlace');
  }
}

@Component({
  selector: 'fd-reset-password',
  imports: [AuthBrandComponent, ReactiveFormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="auth-page">
      <form class="card auth-card" [formGroup]="form" (ngSubmit)="submit()">
        <fd-auth-brand />
        <h1>Nueva contraseña</h1>
        @if (done()) {
          <p class="info" role="status">Contraseña cambiada. Se han cerrado todas tus sesiones.</p>
        } @else {
          <label class="field">Contraseña (de 12 a 128 caracteres)<input type="password" formControlName="password" autocomplete="new-password" /></label>
          <label class="field">Repite la contraseña<input type="password" formControlName="confirm" autocomplete="new-password" /></label>
          @if (form.errors?.['mismatch'] && form.controls.confirm.dirty) { <p class="error" role="alert">Las contraseñas no coinciden</p> }
          @if (error(); as text) { <p class="error" role="alert">{{ text }}</p> }
          <button class="btn primary" type="submit" [disabled]="form.invalid || busy() || !token">Cambiar contraseña</button>
        }
        <p class="links"><a routerLink="/login">Ir al inicio de sesión</a></p>
      </form>
    </main>
  `,
})
export class ResetPasswordComponent extends FormPage {
  private readonly session = inject(IamSession);
  protected readonly token = inject(ActivatedRoute).snapshot.queryParamMap.get('token');
  protected readonly done = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({ password: ['', passwordValidators], confirm: ['', Validators.required] }, { validators: passwordsMatch('password', 'confirm') });

  protected async submit(): Promise<void> {
    if (this.form.invalid || !this.token) return;
    const token = this.token;
    await this.run(async () => (await this.session.resetPassword(token, this.form.getRawValue().password), this.done.set(true)), 'El enlace no es válido o ha caducado');
  }
}

@Component({
  selector: 'fd-accept-invitation',
  imports: [AuthBrandComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="auth-page">
      <section class="card auth-card" role="status">
        <fd-auth-brand />
        <h1>Invitación</h1>
        @if (error(); as text) { <p class="error" role="alert">{{ text }}</p> }
        @else if (done()) { <p class="info">Ya eres miembro (solo lectura). La cuenta aparece en el selector de cuentas.</p> }
        @else { <p class="muted">Aceptando…</p> }
        <p class="links"><a routerLink="/">Ir a la aplicación</a></p>
      </section>
    </main>
  `,
})
export class AcceptInvitationComponent extends FormPage {
  private readonly api = inject(AccountApi);
  private readonly session = inject(IamSession);
  protected readonly done = signal(false);

  constructor() {
    super();
    const token = inject(ActivatedRoute).snapshot.queryParamMap.get('token');
    if (!token) this.error.set('Falta el enlace de la invitación');
    else {
      void this.run(async () => {
        await this.api.acceptInvitation(token);
        await this.session.reloadProfile();
        this.done.set(true);
      }, 'La invitación no es válida, ha caducado o es de otro correo');
    }
  }
}

@Component({
  selector: 'fd-legal',
  imports: [AuthBrandComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="auth-page">
      <article class="card auth-card legal">
        <fd-auth-brand />
        <h1>Privacidad y condiciones</h1>
        <h2>Qué datos guardamos</h2>
        <p>Tu correo, tu nombre, un resumen irreversible (Argon2id) de tu contraseña, tus preferencias de apariencia y el registro de accesos, con la IP anonimizada, para proteger tu cuenta. Tus documentos se guardan en el almacenamiento de archivos configurado para esta instalación.</p>
        <h2>Cookies</h2>
        <p>Solo una cookie técnica de sesión (HttpOnly) necesaria para mantener tu acceso. No usamos cookies de publicidad ni de seguimiento.</p>
        <h2>Tus derechos</h2>
        <p>Puedes acceder, rectificar y suprimir tus datos, y retirar tu cuenta, desde Ajustes. Para cualquier solicitud adicional, escribe al administrador de tu instalación.</p>
        <h2>Condiciones</h2>
        <p>Usa el servicio de forma lícita y mantén tus credenciales en secreto. Los administradores de una cuenta gestionan sus miembros y roles.</p>
        <p class="links"><a routerLink="/login">Volver</a></p>
      </article>
    </main>
  `,
})
export class LegalComponent {}
