import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { AccountApi } from '../../core/account-api';
import { GoogleSignIn } from '../../core/google-signin';
import { PreferencesService } from '../../core/preferences.service';
import { AuthError, IamSession } from '../../core/session';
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
  safeRedirect,
} from './auth.components';

/** Sin zonas, `whenStable` no espera a las promesas encadenadas del componente: se cede el turno y se repinta. */
const settle = async (fixture: { detectChanges(): void }) => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  fixture.detectChanges();
};

const STRONG = 'una-contraseña-larga'; // secret-guard: allow

const session = {
  login: vi.fn(),
  completeMfa: vi.fn(),
  register: vi.fn(),
  verifyEmail: vi.fn(),
  forgotPassword: vi.fn(),
  resetPassword: vi.fn(),
  logout: vi.fn(),
  loginWithGoogle: vi.fn(),
  selectAccount: vi.fn(),
  reloadProfile: vi.fn(),
  restore: vi.fn(),
  restored: () => true,
  handoffError: () => null,
  isAuthenticated: vi.fn(),
  accounts: signal([{ id: 'a1', name: 'Ana', role: 'admin', isPrimary: true }]),
  orgSlug: 'a1',
  role: 'admin',
  user: { id: 'u1', email: 'ana@example.com', fullName: 'Ana García' },
  embedded: false,
};

const google = { config: vi.fn(), requestCode: vi.fn(), preload: vi.fn() };

function setup<T>(component: new () => T, query: Record<string, string> = {}) {
  TestBed.configureTestingModule({
    imports: [component as never],
    providers: [
      provideRouter([]),
      { provide: IamSession, useValue: session },
      { provide: GoogleSignIn, useValue: google },
      { provide: AccountApi, useValue: { acceptInvitation: vi.fn().mockResolvedValue({ accountId: 'a1' }) } },
      { provide: PreferencesService, useValue: { prefs: signal({ locale: null, theme: null, uiScale: null, navPosition: null }), load: vi.fn() } },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
    ],
  });
  const navigateByUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(component);
  fixture.detectChanges();
  return { fixture, root: fixture.nativeElement as HTMLElement, navigateByUrl, navigate };
}

const fill = (root: HTMLElement, values: Record<string, string | boolean>) => {
  for (const [name, value] of Object.entries(values)) {
    const input = root.querySelector<HTMLInputElement>(`[formControlName=${name}]`)!;
    if (typeof value === 'boolean') {
      input.checked = value;
      input.dispatchEvent(new Event('change'));
    } else {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
  }
};
const submit = async (fixture: { detectChanges(): void }, root: HTMLElement) => {
  root.querySelector('form')!.dispatchEvent(new Event('submit'));
  await settle(fixture);
};

beforeEach(() => Object.values(session).forEach((fn) => typeof fn === 'function' && 'mockReset' in fn && (fn as ReturnType<typeof vi.fn>).mockReset()));

describe('pantallas de acceso', () => {
  it('login: entra, recuerda el dispositivo y vuelve a la ruta pedida', async () => {
    session.login.mockResolvedValue(null);
    const { fixture, root, navigateByUrl } = setup(LoginComponent, { redirect: '/p/abc' });
    fill(root, { email: 'ana@example.com', password: STRONG, remember: false });
    await submit(fixture, root);
    expect(session.login).toHaveBeenCalledWith('ana@example.com', STRONG, false);
    expect(navigateByUrl).toHaveBeenCalledWith('/p/abc');
  });

  it('login: credenciales erróneas muestran el mensaje en una región de alerta y no navegan', async () => {
    session.login.mockRejectedValue(new AuthError('Correo o contraseña incorrectos', 401));
    const { fixture, root, navigateByUrl } = setup(LoginComponent);
    fill(root, { email: 'ana@example.com', password: 'mala' });
    await submit(fixture, root);
    fixture.detectChanges();
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(root.querySelector('[role=alert]')!.textContent).toContain('Correo o contraseña incorrectos');
  });

  it('login con segundo factor: pide el código, lo envía con el desafío y entra', async () => {
    session.login.mockResolvedValue({ mfaRequired: true, challenge: 'desafio-firmado' });
    session.completeMfa.mockResolvedValue(undefined);
    const { fixture, root, navigateByUrl } = setup(LoginComponent);
    fill(root, { email: 'ana@example.com', password: STRONG });
    await submit(fixture, root);
    fixture.detectChanges();
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(root.querySelector('[formControlName=code]')).not.toBeNull();
    expect(root.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
    fill(root, { code: '123456' });
    await submit(fixture, root);
    expect(session.completeMfa).toHaveBeenCalledWith('desafio-firmado', '123456');
    expect(session.login).toHaveBeenCalledTimes(1);
    expect(navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('login: el botón se desactiva con el formulario inválido', () => {
    const { root } = setup(LoginComponent);
    expect(root.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
  });

  it('safeRedirect nunca permite redirecciones a otro sitio', () => {
    expect(safeRedirect('/p/1')).toBe('/p/1');
    expect(safeRedirect('//evil.example.com')).toBe('/');
    expect(safeRedirect('https://evil.example.com')).toBe('/');
    expect(safeRedirect(null)).toBe('/');
  });

  it('registro: exige 12 caracteres y aceptar las condiciones; al enviar muestra «revisa tu correo»', async () => {
    session.register.mockResolvedValue(undefined);
    const { fixture, root } = setup(RegisterComponent);
    fill(root, { displayName: 'Ana', email: 'nueva@example.com', password: 'corta', acceptTerms: true });
    expect(root.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
    fill(root, { password: STRONG, confirm: 'otra-contraseña-distinta', acceptTerms: true });
    expect(root.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
    fixture.detectChanges();
    expect(root.textContent).toContain('Las contraseñas no coinciden');
    fill(root, { confirm: STRONG, acceptTerms: false });
    expect(root.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
    fill(root, { acceptTerms: true });
    await submit(fixture, root);
    fixture.detectChanges();
    expect(session.register).toHaveBeenCalledWith({ displayName: 'Ana', email: 'nueva@example.com', password: STRONG });
    expect(root.textContent).toContain('Revisa tu correo');
  });

  it('confirmar correo: usa el token del enlace y avisa del resultado', async () => {
    session.verifyEmail.mockResolvedValue(undefined);
    const { fixture, root } = setup(VerifyEmailComponent, { token: 'tok' });
    await settle(fixture);
    fixture.detectChanges();
    expect(session.verifyEmail).toHaveBeenCalledWith('tok');
    expect(root.textContent).toContain('Correo confirmado');
  });

  it('confirmar correo sin token o con token caducado muestra un error', async () => {
    expect(setup(VerifyEmailComponent).root.querySelector('[role=alert]')).not.toBeNull();
    TestBed.resetTestingModule();
    session.verifyEmail.mockRejectedValue(new AuthError('El enlace no es válido o ha caducado', 400));
    const { fixture, root } = setup(VerifyEmailComponent, { token: 'viejo' });
    await settle(fixture);
    fixture.detectChanges();
    expect(root.querySelector('[role=alert]')!.textContent).toContain('caducado');
  });

  it('olvidé mi contraseña: confirma sin revelar si el correo existe', async () => {
    session.forgotPassword.mockResolvedValue(undefined);
    const { fixture, root } = setup(ForgotPasswordComponent);
    fill(root, { email: 'cualquiera@example.com' });
    await submit(fixture, root);
    fixture.detectChanges();
    expect(session.forgotPassword).toHaveBeenCalledWith('cualquiera@example.com');
    expect(root.querySelector('[role=status]')!.textContent).toContain('Si el correo está registrado');
  });

  it('restablecer: envía el token y la nueva contraseña; sin token no se puede enviar', async () => {
    session.resetPassword.mockResolvedValue(undefined);
    const { fixture, root } = setup(ResetPasswordComponent, { token: 'tok' });
    fill(root, { password: STRONG, confirm: STRONG });
    await submit(fixture, root);
    fixture.detectChanges();
    expect(session.resetPassword).toHaveBeenCalledWith('tok', STRONG);
    expect(root.textContent).toContain('Contraseña cambiada');

    TestBed.resetTestingModule();
    const noToken = setup(ResetPasswordComponent);
    fill(noToken.root, { password: STRONG, confirm: STRONG });
    expect(noToken.root.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
  });

  it('aceptar invitación: acepta con el token y recarga el perfil', async () => {
    const { fixture, root } = setup(AcceptInvitationComponent, { token: 'inv' });
    await settle(fixture);
    fixture.detectChanges();
    expect(session.reloadProfile).toHaveBeenCalled();
    expect(root.textContent).toContain('Ya eres miembro');
  });

  it('el guard redirige al login conservando la ruta cuando no hay sesión, y deja pasar con sesión', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: IamSession, useValue: session }] });
    session.isAuthenticated.mockReturnValue(false);
    const denied = await TestBed.runInInjectionContext(() => authGuard({} as never, { url: '/p/1' } as never));
    expect(String(denied)).toBe('/login?redirect=%2Fp%2F1');
    session.isAuthenticated.mockReturnValue(true);
    expect(await TestBed.runInInjectionContext(() => authGuard({} as never, { url: '/p/1' } as never))).toBe(true);
  });
});

describe('shell embebido en GradualHQ', () => {
  afterEach(() => (session.embedded = false));

  it('no pinta cabecera ni menú lateral propios: los aporta el host', () => {
    session.embedded = true;
    const { root } = setup(AppShellComponent);
    expect(root.querySelector('.shell-header')).toBeNull();
    expect(root.querySelector('#side-nav')).toBeNull();
    expect(root.querySelector('#main')).not.toBeNull();
  });

  it('en solitario mantiene cabecera y menú', () => {
    const { root } = setup(AppShellComponent);
    expect(root.querySelector('.shell-header')).not.toBeNull();
    expect(root.querySelector('#side-nav')).not.toBeNull();
  });
});

describe('menú de usuario (AppShellComponent)', () => {
  const open = (root: HTMLElement, fixture: { detectChanges(): void }) => {
    root.querySelector<HTMLButtonElement>('.user-trigger')!.click();
    fixture.detectChanges();
  };

  it('es un botón con aria-haspopup y aria-expanded que abre un menú con Ajustes, Cambiar foto y Cerrar sesión', async () => {
    const { fixture, root } = setup(AppShellComponent);
    const trigger = root.querySelector<HTMLButtonElement>('.user-trigger')!;
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    open(root, fixture);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const items = [...root.querySelectorAll('[role=menuitem]')].map((i) => i.textContent!.trim());
    expect(items).toEqual(['Ajustes', 'Cambiar foto en GradualHQ', 'Cerrar sesión']);
    expect(root.querySelector('.menu-info')!.textContent).toContain('ana@example.com');
  });

  it('Escape cierra el menú y devuelve el foco al botón; las flechas recorren las opciones', async () => {
    const { fixture, root } = setup(AppShellComponent);
    open(root, fixture);
    await Promise.resolve();
    const items = [...root.querySelectorAll<HTMLElement>('[role=menuitem]')];
    expect(document.activeElement).toBe(items[0]);
    const menu = root.querySelector('#user-menu')!;
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(items[1]);
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(items[0]);
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('#user-menu')).toBeNull();
    expect(document.activeElement).toBe(root.querySelector('.user-trigger'));
  });

  it('muestra la foto del usuario si la tiene y sus iniciales si no, y enlaza a GradualHQ para cambiarla', () => {
    const { fixture, root } = setup(AppShellComponent);
    expect(root.querySelector('.user-trigger img')).toBeNull();
    expect(root.querySelector('.user-trigger gh-avatar')!.textContent!.trim()).not.toBe('');
    open(root, fixture);
    expect(root.querySelector<HTMLAnchorElement>('[role=menuitem][target=_blank]')!.getAttribute('rel')).toBe('noopener');
  });

  it('un clic fuera lo cierra', () => {
    const { fixture, root } = setup(AppShellComponent);
    open(root, fixture);
    document.body.click();
    fixture.detectChanges();
    expect(root.querySelector('#user-menu')).toBeNull();
  });

  it('cerrar sesión llama al servidor y lleva al login', async () => {
    session.logout.mockResolvedValue(undefined);
    const { fixture, root, navigate } = setup(AppShellComponent);
    open(root, fixture);
    root.querySelector<HTMLButtonElement>('button[role=menuitem]')!.click();
    await settle(fixture);
    expect(session.logout).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('con varias cuentas aparece el selector y al cambiar vuelve a la raíz; el Manual de la API solo lo ve el Owner', async () => {
    session.accounts.set([
      { id: 'a1', name: 'Ana', role: 'admin', isPrimary: true },
      { id: 'a2', name: 'Equipo', role: 'viewer', isPrimary: false },
    ]);
    session.selectAccount.mockResolvedValue(undefined);
    const { fixture, root, navigateByUrl } = setup(AppShellComponent);
    const select = root.querySelector<HTMLSelectElement>('.org-select select')!;
    expect(select.options.length).toBe(2);
    select.value = 'a2';
    select.dispatchEvent(new Event('change'));
    await settle(fixture);
    expect(session.selectAccount).toHaveBeenCalledWith('a2');
    expect(navigateByUrl).toHaveBeenCalledWith('/');
    expect(root.textContent).not.toContain('Manual de la API');
    session.accounts.set([{ id: 'a1', name: 'Ana', role: 'admin', isPrimary: true }]);
  });

  it('la posición del menú lateral y el plegado se reflejan en el DOM', () => {
    const { fixture, root } = setup(AppShellComponent);
    const body = root.querySelector('.shell-body')!;
    expect(body.getAttribute('data-nav')).toBe('left');
    root.querySelector<HTMLButtonElement>('header .btn.small')!.click();
    fixture.detectChanges();
    expect(body.getAttribute('data-collapsed')).toBe('true');
  });

  it('Google: el botón está en login y registro; sin configurar avisa y con configuración abre sesión con el código', async () => {
    google.config.mockResolvedValueOnce({ enabled: false, clientId: null });
    const { fixture, root } = setup(LoginComponent);
    const button = () => root.querySelector<HTMLButtonElement>('fd-google-button button')!;
    expect(button().textContent).toContain('Continuar con Google');
    button().click();
    await settle(fixture);
    expect(root.querySelector('fd-google-button [role=alert]')!.textContent).toContain('no está configurado');
    expect(session.loginWithGoogle).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    google.config.mockResolvedValueOnce({ enabled: true, clientId: 'cliente.apps.googleusercontent.com' });
    google.requestCode.mockResolvedValueOnce('codigo-123');
    session.loginWithGoogle.mockResolvedValueOnce(undefined);
    const { navigateByUrl, ...second } = setup(LoginComponent, { redirect: '/settings' });
    second.root.querySelector<HTMLButtonElement>('fd-google-button button')!.click();
    await settle(second.fixture);
    expect(google.requestCode).toHaveBeenCalledWith('cliente.apps.googleusercontent.com');
    expect(session.loginWithGoogle).toHaveBeenCalledWith('codigo-123');
    expect(navigateByUrl).toHaveBeenCalledWith('/settings');

    TestBed.resetTestingModule();
    expect(setup(RegisterComponent).root.querySelector('fd-google-button button')!.textContent).toContain('Registrarme con Google');
  });
});

describe('marca de las pantallas de acceso', () => {
  const screens: [string, new () => unknown, Record<string, string>][] = [
    ['login', LoginComponent, {}],
    ['registro', RegisterComponent, {}],
    ['recuperar contraseña', ForgotPasswordComponent, {}],
    ['nueva contraseña', ResetPasswordComponent, { token: 't' }],
    ['confirmación de correo', VerifyEmailComponent, { token: 't' }],
    ['invitación', AcceptInvitationComponent, { token: 't' }],
    ['legal', LegalComponent, {}],
  ];

  it.each(screens)('%s: el logo queda a la izquierda del nombre de la aplicación', (_name, component, query) => {
    const { root } = setup(component, query);
    const brand = root.querySelector('.auth-brand')!;
    expect(brand.firstElementChild!.tagName).toBe('IMG');
    expect(brand.lastElementChild!.textContent!.trim()).toBe('AGHHabitu');
    expect(brand.firstElementChild!.compareDocumentPosition(brand.lastElementChild!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Google: precarga la configuración y el script al mostrar el botón, antes del clic', () => {
    google.preload.mockClear();
    setup(LoginComponent);
    expect(google.preload).toHaveBeenCalledTimes(1);
  });
});
