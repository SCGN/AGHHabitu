import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CanActivateFn, Router, RouterLink, RouterOutlet, ActivatedRoute } from '@angular/router';
import { ConfigService } from '../../core/config.service';
import { StandaloneError, StandaloneSession } from '../../core/session';

declare const google: {
  accounts: {
    id: {
      initialize(config: { client_id: string; callback: (response: { credential: string }) => void }): void;
      renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
    };
  };
};

const message = (error: unknown, fallback: string) => (error instanceof StandaloneError ? error.message : fallback);

/** Solo el modo autónomo: dentro de GradualHQ la sesión llega ya resuelta. */
export const standaloneGuard: CanActivateFn = async (_route, state) => {
  const session = inject(StandaloneSession);
  const router = inject(Router);
  if (!session.restored()) await session.restore();
  return session.isAuthenticated() ? true : router.createUrlTree(['/login'], { queryParams: { redirect: state.url } });
};

/** Evita redirecciones abiertas: solo se admiten rutas internas. */
export const safeRedirect = (value: string | null | undefined): string => (value && value.startsWith('/') && !value.startsWith('//') ? value : '/');

@Component({
  selector: 'fh-standalone-shell',
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="shell-header">
      <strong class="brand">GradualHQ Habitu</strong>
      @if (session.organizations().length > 1) {
        <select aria-label="Organización" (change)="session.selectOrganization($any($event.target).value)">
          @for (org of session.organizations(); track org.slug) { <option [value]="org.slug" [selected]="org.slug === session.orgSlug">{{ org.name }}</option> }
        </select>
      }
      <span class="user">{{ session.user.fullName }} <button class="btn small" type="button" (click)="logout()">Salir</button></span>
    </header>
    <main class="content"><router-outlet /></main>
  `,
})
export class StandaloneShellComponent {
  protected readonly session = inject(StandaloneSession);
  private readonly router = inject(Router);

  protected async logout(): Promise<void> {
    await this.session.logout().catch(() => undefined);
    await this.router.navigate(['/login']);
  }
}

@Component({
  selector: 'fh-login',
  imports: [ReactiveFormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="auth-page">
      <form class="card auth-card" [formGroup]="form" (ngSubmit)="submit()">
        <h1>GradualHQ Habitu</h1>
        <p class="muted">Inicia sesión con tu cuenta de GradualHQ</p>
        <label class="field">Correo electrónico<input type="email" formControlName="email" autocomplete="username" /></label>
        <label class="field">Contraseña<input type="password" formControlName="password" autocomplete="current-password" /></label>
        @if (error(); as text) { <p class="error" role="alert">{{ text }}</p> }
        <button class="btn primary" type="submit" [disabled]="form.invalid || busy()">Iniciar sesión</button>
        @if (configService.config().googleClientId) {
          <div class="auth-divider"><span>o continúa con</span></div>
          <div class="google-btn" #googleButton></div>
        }
        <p class="links"><a routerLink="/forgot-password">¿Has olvidado la contraseña?</a><a routerLink="/register">Crear cuenta</a></p>
      </form>
    </main>
  `,
})
export class LoginComponent {
  private readonly session = inject(StandaloneSession);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly configService = inject(ConfigService);
  private readonly googleButton = viewChild<ElementRef<HTMLDivElement>>('googleButton');
  protected readonly form = inject(FormBuilder).nonNullable.group({ email: ['', [Validators.required, Validators.email]], password: ['', Validators.required] });
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    afterNextRender(() => this.initGoogleButton());
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const { email, password } = this.form.getRawValue();
      await this.session.login(email, password);
      await this.router.navigateByUrl(safeRedirect(this.route.snapshot.queryParamMap.get('redirect')));
    } catch (error) {
      this.error.set(message(error, 'No se ha podido iniciar sesión'));
    } finally {
      this.busy.set(false);
    }
  }

  /** Carga el SDK de Google Identity Services bajo demanda y monta el botón oficial de "Continuar con Google". */
  private initGoogleButton(): void {
    const clientId = this.configService.config().googleClientId;
    const container = this.googleButton()?.nativeElement;
    if (!clientId || !container) return;

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      google.accounts.id.initialize({
        client_id: clientId,
        callback: (response) => void this.handleGoogleCredential(response.credential),
      });
      google.accounts.id.renderButton(container, { theme: 'outline', size: 'large', width: 360, text: 'continue_with', locale: 'es' });
    };
    document.head.appendChild(script);
  }

  private async handleGoogleCredential(idToken: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.session.loginWithGoogle(idToken);
      await this.router.navigateByUrl(safeRedirect(this.route.snapshot.queryParamMap.get('redirect')));
    } catch (error) {
      this.error.set(message(error, 'No se ha podido iniciar sesión con Google'));
    } finally {
      this.busy.set(false);
    }
  }
}

@Component({
  selector: 'fh-register',
  imports: [ReactiveFormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="auth-page">
      @if (!verifying()) {
        <form class="card auth-card" [formGroup]="form" (ngSubmit)="submit()">
          <h1>Crear cuenta</h1>
          <label class="field">Nombre completo<input formControlName="fullName" autocomplete="name" /></label>
          <label class="field">Correo electrónico<input type="email" formControlName="email" autocomplete="username" /></label>
          <label class="field">Contraseña (mínimo 6)<input type="password" formControlName="password" autocomplete="new-password" /></label>
          @if (error(); as text) { <p class="error" role="alert">{{ text }}</p> }
          <button class="btn primary" type="submit" [disabled]="form.invalid || busy()">Registrarme</button>
          <p class="links"><a routerLink="/login">Ya tengo cuenta</a></p>
        </form>
      } @else {
        <form class="card auth-card" [formGroup]="otpForm" (ngSubmit)="verify()">
          <h1>Verifica tu correo</h1>
          <p class="muted">Introduce el código de 6 dígitos enviado a {{ form.getRawValue().email }}.</p>
          <label class="field">Código<input formControlName="otp" inputmode="numeric" maxlength="6" autocomplete="one-time-code" /></label>
          @if (error(); as text) { <p class="error" role="alert">{{ text }}</p> }
          <button class="btn primary" type="submit" [disabled]="otpForm.invalid || busy()">Verificar</button>
        </form>
      }
    </main>
  `,
})
export class RegisterComponent {
  private readonly session = inject(StandaloneSession);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly form = this.fb.group({
    fullName: ['', Validators.minLength(2)],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });
  protected readonly otpForm = this.fb.group({ otp: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]] });
  protected readonly verifying = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async submit(): Promise<void> {
    if (this.form.invalid) return;
    await this.run(async () => {
      const { fullName, email, password } = this.form.getRawValue();
      const needsVerification = await this.session.register({ email, password, fullName: fullName || undefined });
      if (needsVerification) this.verifying.set(true);
      else await this.router.navigateByUrl('/');
    }, 'No se ha podido crear la cuenta');
  }

  protected async verify(): Promise<void> {
    if (this.otpForm.invalid) return;
    await this.run(async () => {
      await this.session.verifyEmail(this.form.getRawValue().email, this.otpForm.getRawValue().otp);
      await this.router.navigateByUrl('/');
    }, 'El código no es válido o ha caducado');
  }

  private async run(action: () => Promise<void>, fallback: string): Promise<void> {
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
  selector: 'fh-forgot-password',
  imports: [ReactiveFormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="auth-page">
      <form class="card auth-card" [formGroup]="form" (ngSubmit)="submit()">
        <h1>Recuperar contraseña</h1>
        @if (sent()) {
          <p class="info" role="status">Si el correo está registrado en GradualHQ, recibirás un enlace para restablecer la contraseña.</p>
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
export class ForgotPasswordComponent {
  private readonly session = inject(StandaloneSession);
  protected readonly form = inject(FormBuilder).nonNullable.group({ email: ['', [Validators.required, Validators.email]] });
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async submit(): Promise<void> {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.session.forgotPassword(this.form.getRawValue().email);
      this.sent.set(true);
    } catch (error) {
      this.error.set(message(error, 'No se ha podido enviar el enlace'));
    } finally {
      this.busy.set(false);
    }
  }
}
