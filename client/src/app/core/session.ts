import { Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import type { AppTokenResponse, GradualSession, MenuResponse } from '@gradualhq/contracts/schemas';
import { ConfigService } from './config.service';

/**
 * Sesión de la app. En modo embebido la crea el host (createRoutes(session)); en modo autónomo la implementa
 * StandaloneSession. La app solo conoce esta interfaz: nunca ve el token maestro del host.
 */
export const HABITU_SESSION = new InjectionToken<GradualSession>('HABITU_SESSION');

const RENEW_MARGIN_MS = 60_000;
/** Las rutas de autenticación responden 401 por credenciales, no por sesión caducada; app-token sí depende de la sesión. */
const canRenewSession = (path: string) => !path.startsWith('/auth/') || path === '/auth/app-token';
const STORAGE_KEY = 'gradualhq-habitu.org';
/** Clave anterior al renombrado a GradualHQ: se lee para no perder la organización recordada. */
const LEGACY_STORAGE_KEY = 'flowhabitu.org';

interface Me {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
}

interface OrgInfo {
  slug: string;
  name: string;
  role: string;
}

export class StandaloneError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Modo autónomo: la app tiene su propio login/registro/recuperación, pero las credenciales se validan SIEMPRE contra
 * GradualHQ (no hay usuarios locales). La sesión con GradualHQ viaja en cookies HttpOnly; el token acotado de esta app
 * se pide a GradualHQ y se guarda solo en memoria.
 */
@Injectable({ providedIn: 'root' })
export class StandaloneSession implements GradualSession {
  private readonly config = inject(ConfigService);
  private tokenCache = new Map<string, Promise<AppTokenResponse>>();
  private readonly peerApis = signal<Record<string, string>>({});
  private readonly _capabilities = signal<string[] | undefined>(undefined);
  private renewing: Promise<boolean> | null = null;

  private readonly _user = signal<Me | null>(null);
  private readonly _org = signal<OrgInfo | null>(null);
  readonly organizations = signal<OrgInfo[]>([]);
  readonly restored = signal(false);
  readonly isAuthenticated = computed(() => this._user() !== null && this._org() !== null);

  get appKey(): string {
    return this.config.config().appKey;
  }
  get apiBaseUrl(): string {
    return this.config.config().apiUrl;
  }
  get orgSlug(): string {
    return this._org()?.slug ?? '';
  }
  get role(): string {
    return this._org()?.role ?? 'member';
  }
  get capabilities(): readonly string[] | undefined {
    return this._capabilities();
  }
  get user(): GradualSession['user'] {
    const user = this._user();
    return { id: user?.id ?? '', email: user?.email ?? '', fullName: user?.fullName, avatarUrl: user?.avatarUrl };
  }

  private async host<T>(path: string, init: RequestInit = {}, renewed = false): Promise<T> {
    const response = await fetch(`${this.config.config().gradualhqApiUrl}${path}`, {
      ...init,
      credentials: 'include',
      headers: { 'content-type': 'application/json', ...init.headers },
    });
    if (response.status === 401 && !renewed && canRenewSession(path) && (await this.renewSession())) {
      return this.host<T>(path, init, true);
    }
    const body = (await response.json().catch(() => null)) as { data?: T; error?: { message?: string } } | null;
    if (!response.ok) throw new StandaloneError(body?.error?.message ?? `Error ${response.status}`, response.status);
    return (body && 'data' in body ? body.data : body) as T;
  }

  /**
   * La cookie de acceso de GradualHQ dura 15 min y la de refresco 7 días: ante un 401 se renueva la sesión una sola vez,
   * compartida por todas las peticiones concurrentes, igual que hace el interceptor del host.
   */
  private renewSession(): Promise<boolean> {
    this.renewing ??= fetch(`${this.config.config().gradualhqApiUrl}/auth/refresh`, { method: 'POST', credentials: 'include' })
      .then((response) => response.ok, () => false)
      .finally(() => (this.renewing = null));
    return this.renewing;
  }

  /** ¿Hay ya una sesión con GradualHQ (cookie)? Se llama al arrancar. */
  async restore(): Promise<void> {
    try {
      await this.establish();
    } catch {
      this._user.set(null);
      this._org.set(null);
    } finally {
      this.restored.set(true);
    }
  }

  private async establish(): Promise<void> {
    const [me, orgs] = await Promise.all([this.host<Me>('/users/me'), this.host<OrgInfo[]>('/organizations')]);
    if (orgs.length === 0) throw new StandaloneError('El usuario no pertenece a ninguna organización', 403);
    this._user.set(me);
    this.organizations.set(orgs);
    this._org.set(orgs.find((o) => o.slug === readStored()) ?? orgs[0]);
    this.tokenCache.clear();
    await this.loadPeers();
  }

  /** URLs de las demás apps instaladas (para llamadas entre apps con token propio de cada una) y capacidades del rol en esta. */
  private async loadPeers(): Promise<void> {
    try {
      const menu = await this.host<Pick<MenuResponse, 'apps' | 'capabilities'>>(`/apps/menu?orgSlug=${encodeURIComponent(this.orgSlug)}`);
      this.peerApis.set(Object.fromEntries(menu.apps.filter((a) => a.apiBaseUrl).map((a) => [a.key, a.apiBaseUrl as string])));
      const self = menu.apps.find((a) => a.key === this.appKey);
      this._capabilities.set(self ? menu.capabilities?.[self.id] : undefined);
    } catch {
      this.peerApis.set({});
      this._capabilities.set(undefined);
    }
  }

  async login(email: string, password: string): Promise<void> {
    await this.host('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    await this.establish();
  }

  /** GradualHQ verifica el idToken de Google; aquí solo se reenvía, igual que las credenciales. */
  async loginWithGoogle(idToken: string): Promise<void> {
    await this.host('/auth/google', { method: 'POST', body: JSON.stringify({ idToken }) });
    await this.establish();
  }

  /** @returns true si hay que verificar el correo antes de entrar. */
  async register(input: { email: string; password: string; fullName?: string }): Promise<boolean> {
    const data = await this.host<{ user?: unknown }>('/auth/register', { method: 'POST', body: JSON.stringify(input) });
    if (data.user) {
      await this.establish();
      return false;
    }
    return true;
  }

  async verifyEmail(email: string, otp: string): Promise<void> {
    await this.host('/auth/verify-email', { method: 'POST', body: JSON.stringify({ email, otp }) });
    await this.establish();
  }

  async forgotPassword(email: string): Promise<void> {
    await this.host('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
  }

  selectOrganization(slug: string): void {
    const org = this.organizations().find((o) => o.slug === slug);
    if (!org) return;
    this._org.set(org);
    this.tokenCache.clear();
    void this.loadPeers();
    try {
      localStorage.setItem(STORAGE_KEY, slug);
    } catch {
      // Conveniencia por usuario.
    }
  }

  private async tokenFor(appKey: string): Promise<string> {
    const key = `${appKey}|${this.orgSlug}`;
    const cached = this.tokenCache.get(key);
    if (cached) {
      const value = await cached;
      if (new Date(value.expiresAt).getTime() - Date.now() > RENEW_MARGIN_MS) return value.token;
    }
    const promise = this.host<AppTokenResponse>('/auth/app-token', { method: 'POST', body: JSON.stringify({ appKey, orgSlug: this.orgSlug }) });
    this.tokenCache.set(key, promise);
    promise.catch(() => this.tokenCache.delete(key));
    return (await promise).token;
  }

  getToken(): Promise<string> {
    return this.tokenFor(this.appKey);
  }

  getTokenFor(appKey: string): Promise<string> {
    return this.tokenFor(appKey);
  }

  apiBaseUrlOf(appKey: string): string | null {
    return this.peerApis()[appKey] ?? null;
  }

  async logout(): Promise<void> {
    try {
      await this.host('/auth/logout', { method: 'POST' });
    } finally {
      this._user.set(null);
      this._org.set(null);
      this.tokenCache.clear();
      this.peerApis.set({});
      this._capabilities.set(undefined);
    }
  }
}
