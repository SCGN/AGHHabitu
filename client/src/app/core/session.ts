import { Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import type { HabituSession } from './platform-contracts';
import { ConfigService } from './config.service';
import { FailoverApi } from './failover-api';

/** Sesión de la app: la implementa IamSession. La app solo conoce esta interfaz. */
export const HABITU_SESSION = new InjectionToken<HabituSession>('HABITU_SESSION');

const RENEW_MARGIN_MS = 60_000;
const ACCOUNT_KEY = 'aghhabitu.account';
/** Marca local de «este navegador ha iniciado sesión»: sin ella no se intenta renovar al arrancar (evita un 401 inútil en la consola). */
const SESSION_KEY = 'aghhabitu.session';

export interface AccountInfo {
  id: string;
  name: string;
  role: string;
  isPrimary: boolean;
}

interface Profile {
  id: string;
  email: string;
  displayName: string;
  isOwner: boolean;
  emailVerified: boolean;
  accounts: AccountInfo[];
}

/** El login exige un segundo factor: el desafío solo sirve para `completeMfa`. */
export interface MfaChallenge {
  mfaRequired: true;
  challenge: string;
}

interface SessionPayload {
  accessToken: string;
  expiresIn: number;
  activeAccountId: string | null;
  user: Profile;
}

export class AuthError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

/** Capacidades de cada rol de cuenta en esta app. Administradores: todas (el servidor es quien las impone). */
const ROLE_CAPABILITIES: Record<string, readonly string[] | undefined> = {
  user: ['page.view', 'page.create', 'page.edit'],
  viewer: ['page.view'],
};

function sessionMarker(value?: boolean): boolean {
  try {
    if (value === true) localStorage.setItem(SESSION_KEY, '1');
    else if (value === false) localStorage.removeItem(SESSION_KEY);
    return localStorage.getItem(SESSION_KEY) === '1';
  } catch {
    return true;
  }
}

/** Lee y retira de la URL el código de traspaso (`?handoff=`): no debe quedar en el historial ni en los enlaces que se copien. */
export function takeHandoffCode(): string | null {
  try {
    const url = new URL(window.location.href);
    const code = url.searchParams.get('handoff');
    if (!code) return null;
    url.searchParams.delete('handoff');
    window.history.replaceState(window.history.state, '', url.toString());
    return code;
  } catch {
    return null;
  }
}

function readStoredAccount(): string | null {
  try {
    return localStorage.getItem(ACCOUNT_KEY);
  } catch {
    return null;
  }
}

/**
 * Sesión con identidad propia (ADR 0002): el token de acceso (15 min) vive solo en memoria y el refresh, rotado en cada
 * uso, en una cookie HttpOnly que el JavaScript no puede leer. Ante un 401 se renueva una sola vez, compartida por las
 * peticiones concurrentes.
 */
@Injectable({ providedIn: 'root' })
export class IamSession implements HabituSession {
  private readonly config = inject(ConfigService);
  private readonly failover = inject(FailoverApi);
  private accessToken: string | null = null;
  private expiresAt = 0;
  private renewing: Promise<boolean> | null = null;

  private readonly _profile = signal<Profile | null>(null);
  private readonly _accountId = signal<string | null>(null);
  readonly restored = signal(false);
  /** Parámetros de lanzamiento que GradualHQ definió para esta app (Administración → Aplicaciones). */
  readonly hostParams = signal<Record<string, string>>({});
  /** Motivo por el que el traspaso de sesión desde GradualHQ no abrió sesión (para mostrarlo en la pantalla de acceso). */
  readonly handoffError = signal<string | null>(null);
  readonly profile = this._profile.asReadonly();
  readonly accounts = computed(() => this._profile()?.accounts ?? []);
  readonly activeAccount = computed(() => this.accounts().find((a) => a.id === this._accountId()) ?? null);
  readonly isAuthenticated = computed(() => this._profile() !== null && this.activeAccount() !== null);

  get appKey(): string {
    return this.config.config().appKey;
  }
  get apiBaseUrl(): string {
    return this.config.config().apiUrl;
  }
  get orgSlug(): string {
    return this._accountId() ?? '';
  }
  get role(): string {
    const profile = this._profile();
    if (profile?.isOwner) return 'owner';
    return this.activeAccount()?.role ?? 'viewer';
  }
  get capabilities(): readonly string[] | undefined {
    return ROLE_CAPABILITIES[this.role];
  }
  get user(): HabituSession['user'] {
    const profile = this._profile();
    return { id: profile?.id ?? '', email: profile?.email ?? '', fullName: profile?.displayName };
  }

  /**
   * A dónde va una llamada. Sin AGHFailover, a `apiUrl` con cookies. Con AGHFailover, `/auth/*` (cookie de refresco HttpOnly) va directa al
   * backend activo y el resto, por el proxy con la clave de la app y sin credenciales (el proxy no admite cookies).
   */
  private async target(path: string): Promise<{ base: string; headers: Record<string, string>; credentials: RequestCredentials }> {
    if (!this.failover.enabled) return { base: this.apiBaseUrl, headers: {}, credentials: 'include' };
    if (path.startsWith('/auth')) return { base: await this.failover.authBase(), headers: {}, credentials: 'include' };
    return { base: this.apiBaseUrl, headers: this.failover.headers(), credentials: 'omit' };
  }

  /** Llamada a la API de la app. Con `auth` añade el token de acceso y, si caducó, renueva la sesión una vez. */
  async request<T>(path: string, init: RequestInit & { auth?: boolean } = {}, renewed = false): Promise<T> {
    const { auth = false, ...rest } = init;
    const headers: Record<string, string> = { ...(rest.body ? { 'content-type': 'application/json' } : {}), ...(rest.headers as Record<string, string>) };
    if (auth) headers['authorization'] = `Bearer ${await this.getToken()}`;
    const target = await this.target(path);
    const response = await fetch(`${target.base}${path}`, { ...rest, headers: { ...target.headers, ...headers }, credentials: target.credentials });
    if (response.status === 401 && auth && !renewed && (await this.renewSession())) return this.request<T>(path, init, true);
    if (response.status === 204) return undefined as T;
    const body = (await response.json().catch(() => null)) as { data?: T; error?: { message?: string; code?: string } } | null;
    if (!response.ok) throw new AuthError(body?.error?.message ?? `Error ${response.status}`, response.status, body?.error?.code);
    return (body && 'data' in body ? body.data : body) as T;
  }

  private apply(payload: SessionPayload): void {
    sessionMarker(true);
    this.accessToken = payload.accessToken;
    this.expiresAt = Date.now() + payload.expiresIn * 1000;
    this._profile.set(payload.user);
    const wanted = readStoredAccount();
    const active = payload.activeAccountId ?? payload.user.accounts[0]?.id ?? null;
    this._accountId.set(active && payload.user.accounts.some((a) => a.id === active) ? active : (payload.user.accounts[0]?.id ?? null));
    if (wanted && wanted !== this._accountId() && payload.user.accounts.some((a) => a.id === wanted)) void this.selectAccount(wanted).catch(() => undefined);
  }

  /** Abre la sesión con el código de un solo uso que GradualHQ entregó al navegador; el servidor lo canjea con el host. */
  async acceptHandoff(code: string, remember = true): Promise<void> {
    const payload = await this.request<SessionPayload & { params?: Record<string, string> }>('/auth/host-handoff', { method: 'POST', body: JSON.stringify({ code, remember }) });
    try {
      if (payload.activeAccountId) localStorage.setItem(ACCOUNT_KEY, payload.activeAccountId);
    } catch {
      // sin almacenamiento local: la cuenta activa es la que devuelve el servidor
    }
    this.apply(payload);
    this.hostParams.set(payload.params ?? {});
    this.handoffError.set(null);
    if (!this.isAuthenticated()) throw new AuthError('La cuenta no pertenece a ninguna organización', 403);
  }

  /** Dentro del iframe de GradualHQ: pide un código nuevo al host (solo se acepta de su origen y de la ventana padre). */
  private requestParentHandoff(): Promise<boolean> {
    if (typeof window === 'undefined' || window.parent === window) return Promise.resolve(false);
    const origin = this.config.config().hostOrigin;
    return new Promise((resolve) => {
      const finish = (ok: boolean) => {
        window.removeEventListener('message', onMessage);
        clearTimeout(timer);
        resolve(ok);
      };
      const onMessage = (event: MessageEvent) => {
        if (event.origin !== origin || event.source !== window.parent) return;
        const data = event.data as { type?: string; code?: unknown } | null;
        if (data?.type !== 'gradualhq:handoff' || typeof data.code !== 'string') return;
        this.acceptHandoff(data.code).then(() => finish(true), () => finish(false));
      };
      const timer = setTimeout(() => finish(false), 5000);
      window.addEventListener('message', onMessage);
      window.parent.postMessage({ type: 'gradualhq:handoff-request' }, origin);
    });
  }

  private clear(): void {
    sessionMarker(false);
    this.accessToken = null;
    this.expiresAt = 0;
    this._profile.set(null);
    this._accountId.set(null);
  }

  /** Renovación compartida: la cookie de refresh rota en cada uso, así que dos renovaciones a la vez invalidarían la sesión. */
  private renewSession(): Promise<boolean> {
    this.renewing ??= this.target('/auth/refresh')
      .then((target) => fetch(`${target.base}/auth/refresh`, { method: 'POST', credentials: target.credentials, headers: target.headers }))
      .then(async (response) => {
        if (!response.ok) {
          if (await this.requestParentHandoff()) return true;
          this.clear();
          return false;
        }
        this.apply(((await response.json()) as { data: SessionPayload }).data);
        return true;
      })
      .catch(() => false)
      .finally(() => (this.renewing = null));
    return this.renewing;
  }

  /** ¿Hay ya una sesión (cookie de refresh válida)? Se llama al arrancar. */
  async restore(): Promise<void> {
    try {
      const code = takeHandoffCode();
      if (code) {
        try {
          await this.acceptHandoff(code);
          return;
        } catch (error) {
          this.handoffError.set(error instanceof Error ? error.message : 'No se pudo abrir la sesión desde GradualHQ');
        }
      }
      if (sessionMarker()) await this.renewSession();
      else await this.requestParentHandoff();
    } finally {
      this.restored.set(true);
    }
  }

  /** @returns el desafío si hace falta un segundo factor; `null` si la sesión ya está abierta. */
  async login(email: string, password: string, remember = true): Promise<MfaChallenge | null> {
    const result = await this.request<SessionPayload | MfaChallenge>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password, remember }) });
    if ('mfaRequired' in result) return result;
    this.apply(result);
    if (!this.isAuthenticated()) throw new AuthError('La cuenta no pertenece a ninguna organización', 403);
    return null;
  }

  /** Acceso con el código OAuth de Google (el servidor lo canjea y valida). */
  async loginWithGoogle(code: string, remember = true): Promise<void> {
    this.apply(await this.request<SessionPayload>('/auth/google', { method: 'POST', body: JSON.stringify({ code, remember }) }));
    if (!this.isAuthenticated()) throw new AuthError('La cuenta no pertenece a ninguna organización', 403);
  }

  async completeMfa(challenge: string, code: string): Promise<void> {
    this.apply(await this.request<SessionPayload>('/auth/login/mfa', { method: 'POST', body: JSON.stringify({ challenge, code }) }));
    if (!this.isAuthenticated()) throw new AuthError('La cuenta no pertenece a ninguna organización', 403);
  }

  async register(input: { email: string; password: string; displayName: string }): Promise<void> {
    await this.request('/auth/register', { method: 'POST', body: JSON.stringify({ ...input, acceptTerms: true }) });
  }

  async verifyEmail(token: string): Promise<void> {
    await this.request('/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) });
  }

  async forgotPassword(email: string): Promise<void> {
    await this.request('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
  }

  async resetPassword(token: string, password: string): Promise<void> {
    await this.request('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) });
  }

  async selectAccount(accountId: string): Promise<void> {
    if (accountId === this._accountId()) return;
    const result = await this.request<SessionPayload>('/auth/switch-account', { method: 'POST', body: JSON.stringify({ accountId }) });
    this.accessToken = result.accessToken;
    this.expiresAt = Date.now() + result.expiresIn * 1000;
    this._profile.set(result.user);
    this._accountId.set(result.activeAccountId);
    try {
      localStorage.setItem(ACCOUNT_KEY, accountId);
    } catch {
      // Conveniencia por dispositivo.
    }
  }

  /** Vuelve a leer el perfil (tras aceptar una invitación o cambiar el nombre). */
  async reloadProfile(): Promise<void> {
    this._profile.set(await this.request<Profile>('/auth/me', { auth: true }));
  }

  async getToken(): Promise<string> {
    if (!this.accessToken || this.expiresAt - Date.now() < RENEW_MARGIN_MS) {
      if (!(await this.renewSession()) || !this.accessToken) throw new AuthError('Sesión caducada', 401, 'SESSION_EXPIRED');
    }
    return this.accessToken;
  }

  async logout(): Promise<void> {
    try {
      await this.request('/auth/logout', { method: 'POST' });
    } finally {
      this.clear();
    }
  }
}
