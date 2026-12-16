import { Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import type { HabituSession } from './platform-contracts';
import { ConfigService } from './config.service';
import { FailoverApi } from './failover-api';
import { clearDataCache } from './cache/cache-storage';
import { mark } from './perf/perf-marks';

/** Esperas antes de reintentar la renovación cuando el servidor no responde bien (arranque en frío, saturación, corte breve). */
const RENEW_RETRY_DELAYS_MS = [400, 1500];
const isTransientStatus = (status: number): boolean => status >= 500 || status === 408 || status === 429;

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
  /** Foto de perfil que emite el host; `null` muestra las iniciales. */
  avatarUrl?: string | null;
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
  /** Solo en sesiones «recordadas» y cuando el cliente lo pide (`refreshInBody`). */
  refreshToken?: string;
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

/**
 * Respaldo del refresh de una sesión «recordada»: algunos navegadores móviles no conservan la cookie HttpOnly (cookies de terceros bloqueadas,
 * backend de failover en otro dominio). El servidor prefiere siempre la cookie; este valor solo se usa si la cookie no llega.
 */
const REFRESH_KEY = 'aghhabitu.refresh';

function storedRefresh(value?: string | null): string | null {
  try {
    if (typeof value === 'string') localStorage.setItem(REFRESH_KEY, value);
    else if (value === null) localStorage.removeItem(REFRESH_KEY);
    return localStorage.getItem(REFRESH_KEY);
  } catch {
    return null;
  }
}

const HANDOFF_KEY = `${SESSION_KEY}.handoff`;
/** Pausas entre reintentos cuando la API de la app no contesta (arranque lento, reinicio). */
const RETRY_DELAYS_MS = [1000, 2000, 4000];
/** Espera máxima a que GradualHQ responda a la petición de traspaso. */
const PARENT_TIMEOUT_MS = 20_000;

/** Sesión abierta por traspaso desde GradualHQ: solo vive en esta pestaña (sessionStorage), así que una URL directa nunca la hereda. */
function handoffMarker(value?: boolean): boolean {
  try {
    if (value === true) sessionStorage.setItem(HANDOFF_KEY, '1');
    else if (value === false) sessionStorage.removeItem(HANDOFF_KEY);
    return sessionStorage.getItem(HANDOFF_KEY) === '1';
  } catch {
    return false;
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Resultado de pedir un traspaso a GradualHQ: `silent` = el host no respondió; `network` = la API de la app no contestó. */
type ParentHandoff = 'opened' | 'rejected' | 'network' | 'silent';

function describeHandoffError(error: unknown): string {
  if (error instanceof AuthError) return error.message;
  return 'No se pudo contactar con la aplicación. Comprueba que está en marcha e inténtalo de nuevo.';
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
    return { id: profile?.id ?? '', email: profile?.email ?? '', fullName: profile?.displayName, avatarUrl: profile?.avatarUrl };
  }

  /** La foto se cambia solo en GradualHQ (Mi cuenta → Perfil). */
  get hostProfileUrl(): string {
    return `${this.config.config().hostOrigin}/settings`;
  }

  /**
   * Llamada a la API. Sin AGHFailover, a `apiUrl` con cookies. Con AGHFailover, siempre al backend activo que indica Discovery (sin pasar
   * por el proxy, que puede no tener ruta para la app) y, si no responde, al siguiente candidato: `/auth/*` con la cookie de refresco
   * HttpOnly y el resto con el token y sin credenciales.
   */
  private fetchApi(path: string, init: RequestInit): Promise<Response> {
    if (!this.failover.enabled) return fetch(`${this.apiBaseUrl}${path}`, { ...init, credentials: 'include' });
    return this.failover.fetch((base) => `${base}${path}`, { ...init, credentials: path.startsWith('/auth') ? 'include' : 'omit' });
  }

  /** Llamada a la API de la app. Con `auth` añade el token de acceso y, si caducó, renueva la sesión una vez. */
  async request<T>(path: string, init: RequestInit & { auth?: boolean } = {}, renewed = false): Promise<T> {
    const { auth = false, ...rest } = init;
    const headers: Record<string, string> = { ...(rest.body ? { 'content-type': 'application/json' } : {}), ...(rest.headers as Record<string, string>) };
    if (auth) headers['authorization'] = `Bearer ${await this.getToken()}`;
    const response = await this.fetchApi(path, { ...rest, headers });
    if (response.status === 401 && auth && !renewed && (await this.renewSession())) return this.request<T>(path, init, true);
    if (response.status === 204) return undefined as T;
    const body = (await response.json().catch(() => null)) as { data?: T; error?: { message?: string; code?: string } } | null;
    if (!response.ok) throw new AuthError(body?.error?.message ?? `Error ${response.status}`, response.status, body?.error?.code);
    return (body && 'data' in body ? body.data : body) as T;
  }

  /** Una sesión de login propio persiste en el dispositivo; la de traspaso solo en la pestaña (nunca las dos). */
  private markSession(kind: 'login' | 'handoff'): void {
    sessionMarker(kind === 'login');
    handoffMarker(kind === 'handoff');
  }

  private apply(payload: SessionPayload): void {
    storedRefresh(payload.refreshToken ?? null);
    this.accessToken = payload.accessToken;
    this.expiresAt = Date.now() + payload.expiresIn * 1000;
    this._profile.set(payload.user);
    const wanted = readStoredAccount();
    const active = payload.activeAccountId ?? payload.user.accounts[0]?.id ?? null;
    this._accountId.set(active && payload.user.accounts.some((a) => a.id === active) ? active : (payload.user.accounts[0]?.id ?? null));
    if (wanted && wanted !== this._accountId() && payload.user.accounts.some((a) => a.id === wanted)) void this.selectAccount(wanted).catch(() => undefined);
  }

  /** Abre la sesión con el código de un solo uso que GradualHQ entregó al navegador; el servidor lo canjea con el host. */
  async acceptHandoff(code: string, remember = false): Promise<void> {
    const payload = await this.request<SessionPayload & { params?: Record<string, string> }>('/auth/host-handoff', { method: 'POST', body: JSON.stringify({ code, remember }) });
    try {
      if (payload.activeAccountId) localStorage.setItem(ACCOUNT_KEY, payload.activeAccountId);
    } catch {
      // sin almacenamiento local: la cuenta activa es la que devuelve el servidor
    }
    this.apply(payload);
    this.markSession('handoff');
    this.hostParams.set(payload.params ?? {});
    this.handoffError.set(null);
    if (!this.isAuthenticated()) throw new AuthError('La cuenta no pertenece a ninguna organización', 403);
  }

  /** ¿Está la app dentro de un iframe (de GradualHQ)? */
  get embedded(): boolean {
    return typeof window !== 'undefined' && window.parent !== window;
  }

  /** Canjea el código de la URL; si la API no contesta lo reintenta (el código no se consume si la petición no llegó). */
  private async acceptUrlCode(code: string): Promise<boolean> {
    for (let attempt = 0; ; attempt++) {
      try {
        await this.acceptHandoff(code);
        return true;
      } catch (error) {
        const retry = !(error instanceof AuthError) && attempt < RETRY_DELAYS_MS.length;
        if (!retry) {
          this.handoffError.set(describeHandoffError(error));
          return false;
        }
        await sleep(RETRY_DELAYS_MS[attempt]!);
      }
    }
  }

  /** Dentro del iframe de GradualHQ: pide un código nuevo al host (solo se acepta de su origen y de la ventana padre). */
  private requestParentHandoffOnce(): Promise<ParentHandoff> {
    if (!this.embedded) return Promise.resolve('silent');
    const origin = this.config.config().hostOrigin;
    return new Promise((resolve) => {
      const finish = (outcome: ParentHandoff) => {
        window.removeEventListener('message', onMessage);
        clearTimeout(timer);
        resolve(outcome);
      };
      const onMessage = (event: MessageEvent) => {
        if (event.origin !== origin || event.source !== window.parent) return;
        const data = event.data as { type?: string; code?: unknown } | null;
        if (data?.type !== 'gradualhq:handoff' || typeof data.code !== 'string') return;
        window.removeEventListener('message', onMessage);
        clearTimeout(timer);
        this.acceptHandoff(data.code).then(
          () => resolve('opened'),
          (error) => {
            this.handoffError.set(describeHandoffError(error));
            resolve(error instanceof AuthError ? 'rejected' : 'network');
          },
        );
      };
      const timer = setTimeout(() => finish('silent'), PARENT_TIMEOUT_MS);
      window.addEventListener('message', onMessage);
      window.parent.postMessage({ type: 'gradualhq:handoff-request' }, origin);
    });
  }

  /** Pide el traspaso a GradualHQ, con reintentos si la API de la app no contesta. */
  private async requestParentHandoff(): Promise<ParentHandoff> {
    for (let attempt = 0; ; attempt++) {
      const outcome = await this.requestParentHandoffOnce();
      if (outcome !== 'network' || attempt >= RETRY_DELAYS_MS.length) return outcome;
      await sleep(RETRY_DELAYS_MS[attempt]!);
    }
  }

  /** Acción del botón «Reintentar»: vuelve a pedir el acceso a GradualHQ. */
  async retryHandoff(): Promise<boolean> {
    this.handoffError.set(null);
    const outcome = await this.requestParentHandoff();
    if (outcome === 'silent') this.handoffError.set('GradualHQ no ha respondido. Vuelve a abrir la aplicación desde GradualHQ.');
    return outcome === 'opened';
  }

  /** Avisa a GradualHQ de que la app ya pintó su primera pantalla: hasta entonces el host mantiene su propia pantalla de carga. */
  announceReady(): void {
    if (!this.embedded) return;
    window.parent.postMessage({ type: 'gradualhq:ready' }, this.config.config().hostOrigin);
  }

  /** Contador de cierres de sesión ordenados por GradualHQ: la raíz de la app lo observa para volver al login. */
  readonly hostLogouts = signal(0);
  private listeningForHostLogout = false;

  private listenForHostLogout(): void {
    if (!this.embedded || this.listeningForHostLogout) return;
    this.listeningForHostLogout = true;
    const origin = this.config.config().hostOrigin;
    window.addEventListener('message', (event: MessageEvent) => {
      if (!this.embedded || event.origin !== origin || event.source !== window.parent) return;
      if ((event.data as { type?: string } | null)?.type !== 'gradualhq:logout') return;
      void this.logout()
        .catch(() => undefined)
        .then(() => this.hostLogouts.update((count) => count + 1));
    });
  }

  private clear(): void {
    clearDataCache();
    storedRefresh(null);
    sessionMarker(false);
    handoffMarker(false);
    this.accessToken = null;
    this.expiresAt = 0;
    this._profile.set(null);
    this._accountId.set(null);
  }

  /** Pide la renovación y, si el servidor falla de forma transitoria, la reintenta: perder la sesión por un 5xx obligaría a iniciar sesión de nuevo. */
  private async refreshRequest(): Promise<Response> {
    const send = () => {
      const refreshToken = storedRefresh();
      return this.fetchApi('/auth/refresh', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshInBody: true, ...(refreshToken ? { refreshToken } : {}) }),
      });
    };
    let response = await send();
    for (const delay of RENEW_RETRY_DELAYS_MS) {
      if (!isTransientStatus(response.status)) break;
      await new Promise((resolve) => setTimeout(resolve, delay));
      response = await send();
    }
    return response;
  }

  /** Renovación compartida: la cookie de refresh rota en cada uso, así que dos renovaciones a la vez invalidarían la sesión. */
  private renewSession(): Promise<boolean> {
    this.renewing ??= this.refreshRequest()
      .then(async (response) => {
        if (!response.ok) {
          if (isTransientStatus(response.status)) return false;
          if ((await this.requestParentHandoff()) === 'opened') return true;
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

  /**
   * ¿Hay ya una sesión? Se llama al arrancar. Dentro de GradualHQ manda el host: se canjea el código de la URL o se pide uno nuevo, y la cookie
   * propia solo se usa si el host no responde. Fuera de GradualHQ solo vale el login propio de esta app (nunca una sesión de traspaso de otra pestaña).
   */
  async restore(): Promise<void> {
    mark('app-restore-start');
    try {
      this.listenForHostLogout();
      const code = takeHandoffCode();
      if (code && (await this.acceptUrlCode(code))) return;
      if (this.embedded && (await this.requestParentHandoff()) !== 'silent') return;
      if (sessionMarker() || handoffMarker()) await this.renewSession();
    } finally {
      this.restored.set(true);
      mark('app-restored');
    }
  }

  /** @returns el desafío si hace falta un segundo factor; `null` si la sesión ya está abierta. */
  async login(email: string, password: string, remember = true): Promise<MfaChallenge | null> {
    const result = await this.request<SessionPayload | MfaChallenge>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password, remember, refreshInBody: remember }) });
    if ('mfaRequired' in result) return result;
    this.apply(result);
    this.markSession('login');
    if (!this.isAuthenticated()) throw new AuthError('La cuenta no pertenece a ninguna organización', 403);
    return null;
  }

  /** Acceso con el código OAuth de Google (el servidor lo canjea y valida). */
  async loginWithGoogle(code: string, remember = true): Promise<void> {
    this.apply(await this.request<SessionPayload>('/auth/google', { method: 'POST', body: JSON.stringify({ code, remember, refreshInBody: remember }) }));
    this.markSession('login');
    if (!this.isAuthenticated()) throw new AuthError('La cuenta no pertenece a ninguna organización', 403);
  }

  async completeMfa(challenge: string, code: string): Promise<void> {
    this.apply(await this.request<SessionPayload>('/auth/login/mfa', { method: 'POST', body: JSON.stringify({ challenge, code, refreshInBody: true }) }));
    this.markSession('login');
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
    const result = await this.request<SessionPayload>('/auth/switch-account', { method: 'POST', body: JSON.stringify({ accountId, ...(storedRefresh() ? { refreshToken: storedRefresh() } : {}) }) });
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
