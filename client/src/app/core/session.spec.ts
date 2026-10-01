import { TestBed } from '@angular/core/testing';
import { ConfigService } from './config.service';
import { StandaloneError, StandaloneSession } from './session';

const GRADUALHQ = 'http://localhost:3000/api/v1';
const json = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data }), { status });
const failure = (message: string, status: number) => new Response(JSON.stringify({ error: { message } }), { status });
const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

const me = { id: 'u1', email: 'ana@example.com', fullName: 'Ana' };
const orgs = [
  { slug: 'acme', name: 'Acme', role: 'owner' },
  { slug: 'otra', name: 'Otra', role: 'member' },
];

describe('StandaloneSession: login propio contra GradualHQ', () => {
  const fetchMock = vi.fn();
  let session: StandaloneSession;
  const calls = () => fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${String(url).replace(GRADUALHQ, '')}`);

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    localStorage.clear();
    TestBed.configureTestingModule({});
    session = TestBed.inject(StandaloneSession);
  });
  afterEach(() => vi.unstubAllGlobals());

  const routeFetch = (overrides: Record<string, () => Response> = {}) =>
    fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
      const key = `${init.method ?? 'GET'} ${url.replace(GRADUALHQ, '')}`;
      if (overrides[key]) return overrides[key]();
      if (key === 'GET /users/me') return json(me);
      if (key === 'GET /organizations') return json(orgs);
      if (key.startsWith('GET /apps/menu')) return json({ apps: [{ key: 'gradualhq-kanban', apiBaseUrl: 'http://kanban.test/api/v1' }, { key: 'sinapi' }] });
      if (key === 'POST /auth/login') return json({ user: me });
      if (key === 'POST /auth/app-token') return json({ token: 'tok', expiresAt: inMinutes(15), orgSlug: 'acme' });
      return failure('no encontrado', 404);
    });

  it('login valida contra GradualHQ (con cookies), y carga usuario y organizaciones', async () => {
    routeFetch();
    await session.login('ana@example.com', 'secreto');

    expect(calls()).toEqual(expect.arrayContaining(['POST /auth/login', 'GET /users/me', 'GET /organizations']));
    for (const [, init] of fetchMock.mock.calls) expect(init.credentials).toBe('include');
    expect(session.isAuthenticated()).toBe(true);
    expect(session.orgSlug).toBe('acme');
    expect(session.role).toBe('owner');
    expect(session.user.email).toBe('ana@example.com');
  });

  it('con credenciales erróneas lanza el mensaje del servidor y NO autentica', async () => {
    routeFetch({ 'POST /auth/login': () => failure('Credenciales inválidas', 401) });
    await expect(session.login('ana@example.com', 'mala')).rejects.toMatchObject({ message: 'Credenciales inválidas', status: 401 });
    expect(session.isAuthenticated()).toBe(false);
  });

  it('loginWithGoogle reenvía el idToken a GradualHQ (con cookies) y carga usuario y organizaciones', async () => {
    routeFetch({ 'POST /auth/google': () => json({ user: me }) });
    await session.loginWithGoogle('id-token-google');

    expect(calls()).toEqual(expect.arrayContaining(['POST /auth/google', 'GET /users/me', 'GET /organizations']));
    const googleCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/auth/google'));
    expect(JSON.parse(googleCall![1].body)).toEqual({ idToken: 'id-token-google' });
    for (const [, init] of fetchMock.mock.calls) expect(init.credentials).toBe('include');
    expect(session.isAuthenticated()).toBe(true);
  });

  it('loginWithGoogle con token rechazado lanza el mensaje del servidor y NO autentica', async () => {
    routeFetch({ 'POST /auth/google': () => failure('Token de Google inválido', 401) });
    await expect(session.loginWithGoogle('malo')).rejects.toMatchObject({ message: 'Token de Google inválido', status: 401 });
    await expect(session.loginWithGoogle('malo')).rejects.toBeInstanceOf(StandaloneError);
    expect(session.isAuthenticated()).toBe(false);
  });

  it('restore() con cookie válida autentica; sin ella queda anónimo pero marca la comprobación', async () => {
    routeFetch();
    await session.restore();
    expect(session.isAuthenticated()).toBe(true);
    expect(session.restored()).toBe(true);

    TestBed.resetTestingModule();
    routeFetch({ 'GET /users/me': () => failure('no', 401) });
    const anonymous = TestBed.inject(StandaloneSession);
    await anonymous.restore();
    expect(anonymous.isAuthenticated()).toBe(false);
    expect(anonymous.restored()).toBe(true);
  });

  it('un usuario sin ninguna organización no puede entrar', async () => {
    routeFetch({ 'GET /organizations': () => json([]) });
    await expect(session.login('a@b.co', 'x')).rejects.toBeInstanceOf(StandaloneError);
    expect(session.isAuthenticated()).toBe(false);
  });

  it('getToken pide el token acotado a GradualHQ con la app y la organización, y lo reutiliza mientras sirva', async () => {
    routeFetch();
    await session.login('ana@example.com', 'secreto');
    expect(await session.getToken()).toBe('tok');
    expect(await session.getToken()).toBe('tok');

    const tokenCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/auth/app-token'));
    expect(tokenCalls).toHaveLength(1);
    expect(JSON.parse(tokenCalls[0][1].body)).toEqual({ appKey: 'gradualhq-habitu', orgSlug: 'acme' });
  });

  it('renueva el token cuando le quedan menos de 60 s', async () => {
    let n = 0;
    routeFetch({ 'POST /auth/app-token': () => json({ token: `tok-${++n}`, expiresAt: n === 1 ? inMinutes(0.3) : inMinutes(15), orgSlug: 'acme' }) });
    await session.login('ana@example.com', 'secreto');
    expect(await session.getToken()).toBe('tok-1');
    expect(await session.getToken()).toBe('tok-2');
  });

  it('cambiar de organización descarta el token (pertenece a la anterior) y lo recuerda por usuario', async () => {
    routeFetch();
    await session.login('ana@example.com', 'secreto');
    await session.getToken();
    session.selectOrganization('otra');
    expect(session.orgSlug).toBe('otra');
    await session.getToken();
    const bodies = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/auth/app-token')).map(([, init]) => JSON.parse(init.body).orgSlug);
    expect(bodies).toEqual(['acme', 'otra']);
    expect(localStorage.getItem('gradualhq-habitu.org')).toBe('otra');
  });

  it('selectOrganization ignora una organización que el usuario no tiene', async () => {
    routeFetch();
    await session.login('ana@example.com', 'secreto');
    session.selectOrganization('ajena');
    expect(session.orgSlug).toBe('acme');
  });

  it('register: sin usuario en la respuesta exige verificar el correo; con invitación entra directo', async () => {
    routeFetch({ 'POST /auth/register': () => json({ email: 'n@b.co' }) });
    expect(await session.register({ email: 'n@b.co', password: 'secreto1' })).toBe(true);
    expect(session.isAuthenticated()).toBe(false);

    routeFetch({ 'POST /auth/register': () => json({ email: 'n@b.co', user: me }) });
    expect(await session.register({ email: 'n@b.co', password: 'secreto1' })).toBe(false);
    expect(session.isAuthenticated()).toBe(true);
  });

  it('verifyEmail y forgotPassword usan los endpoints de GradualHQ', async () => {
    routeFetch({ 'POST /auth/verify-email': () => json({ user: me }), 'POST /auth/forgot-password': () => json({}) });
    await session.forgotPassword('a@b.co');
    await session.verifyEmail('a@b.co', '123456');
    expect(calls()).toEqual(expect.arrayContaining(['POST /auth/forgot-password', 'POST /auth/verify-email']));
    expect(session.isAuthenticated()).toBe(true);
  });

  it('logout limpia la sesión aunque el servidor falle', async () => {
    routeFetch({ 'POST /auth/logout': () => failure('boom', 500) });
    await session.login('ana@example.com', 'secreto');
    await session.logout().catch(() => undefined);
    expect(session.isAuthenticated()).toBe(false);
  });
});

describe('StandaloneSession: comunicación con otras apps', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    localStorage.clear();
    TestBed.configureTestingModule({});
    fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
      const key = `${init.method ?? 'GET'} ${url.replace(GRADUALHQ, '')}`;
      if (key === 'GET /users/me') return json(me);
      if (key === 'GET /organizations') return json(orgs);
      if (key === 'POST /auth/login') return json({ user: me });
      if (key.startsWith('GET /apps/menu')) return json({ apps: [{ key: 'gradualhq-kanban', apiBaseUrl: 'http://kanban.test/api/v1' }, { key: 'sinapi' }] });
      if (key === 'POST /auth/app-token') return json({ token: `tok-${JSON.parse(String(init.body)).appKey}`, expiresAt: inMinutes(15), orgSlug: 'acme' });
      return failure('no', 404);
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('getTokenFor pide un token acotado para OTRA app y lo cachea por app', async () => {
    const session = TestBed.inject(StandaloneSession);
    await session.login('ana@example.com', 'secreto');
    expect(await session.getTokenFor('gradualhq-kanban')).toBe('tok-gradualhq-kanban');
    expect(await session.getTokenFor('gradualhq-kanban')).toBe('tok-gradualhq-kanban');
    expect(await session.getToken()).toBe('tok-gradualhq-habitu');
    expect(fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/auth/app-token'))).toHaveLength(2);
  });

  it('apiBaseUrlOf conoce las apps instaladas que tienen API; el resto, null', async () => {
    const session = TestBed.inject(StandaloneSession);
    await session.login('ana@example.com', 'secreto');
    expect(session.apiBaseUrlOf('gradualhq-kanban')).toBe('http://kanban.test/api/v1');
    expect(session.apiBaseUrlOf('sinapi')).toBeNull();
    expect(session.apiBaseUrlOf('desconocida')).toBeNull();
  });
});

describe('ConfigService', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lee config.json y quita barras finales', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ gradualhqApiUrl: 'https://api.acme.io/api/v1/', apiUrl: 'https://docs.acme.io/api/v1//' }))));
    const config = TestBed.inject(ConfigService);
    await config.load();
    expect(config.config()).toMatchObject({ gradualhqApiUrl: 'https://api.acme.io/api/v1', apiUrl: 'https://docs.acme.io/api/v1', googleClientId: '' });
  });

  it('expone el googleClientId de config.json', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ googleClientId: 'cliente.apps.googleusercontent.com' }))));
    const config = TestBed.inject(ConfigService);
    await config.load();
    expect(config.config().googleClientId).toBe('cliente.apps.googleusercontent.com');
  });

  it('si falta o falla config.json usa los valores por defecto', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('offline');
    }));
    const config = TestBed.inject(ConfigService);
    await config.load();
    expect(config.config().appKey).toBe('gradualhq-habitu');
  });
  it('compatibilidad: acepta un config.json anterior al renombrado (flowbaseApiUrl y la clave de app antigua)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ flowbaseApiUrl: 'https://api.acme.io/api/v1/', appKey: 'flowhabitu' }))));
    const config = TestBed.inject(ConfigService);
    await config.load();
    expect(config.config()).toMatchObject({ gradualhqApiUrl: 'https://api.acme.io/api/v1', appKey: 'gradualhq-habitu' });
  });
});
describe('StandaloneSession: renovación de la sesión de GradualHQ', () => {
  const fetchMock = vi.fn();
  let session: StandaloneSession;
  const count = (key: string) =>
    fetchMock.mock.calls.filter(([url, init]) => `${init?.method ?? 'GET'} ${String(url).replace(GRADUALHQ, '')}` === key).length;

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    localStorage.clear();
    TestBed.configureTestingModule({});
    session = TestBed.inject(StandaloneSession);
  });
  afterEach(() => vi.unstubAllGlobals());

  /** Simula la cookie de acceso caducada: todo responde 401 hasta que /auth/refresh tiene éxito. */
  const expiredSession = (refresh: () => Response = () => json({})) => {
    let renewed = false;
    fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
      const key = `${init.method ?? 'GET'} ${url.replace(GRADUALHQ, '')}`;
      if (key === 'POST /auth/refresh') {
        const response = refresh();
        renewed = response.ok;
        return response;
      }
      if (!renewed) return failure('Sesión caducada', 401);
      if (key === 'GET /users/me') return json(me);
      if (key === 'GET /organizations') return json(orgs);
      if (key.startsWith('GET /apps/menu')) return json({ apps: [] });
      if (key === 'POST /auth/app-token') return json({ token: 'renovado', expiresAt: inMinutes(15), orgSlug: 'acme' });
      return failure('no encontrado', 404);
    });
  };

  it('restore() con la cookie de acceso caducada renueva con /auth/refresh y entra sin pedir login', async () => {
    expiredSession();
    await session.restore();

    expect(session.isAuthenticated()).toBe(true);
    expect(count('POST /auth/refresh')).toBe(1);
    const refreshCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/auth/refresh'));
    expect(refreshCall![1].credentials).toBe('include');
  });

  it('varias peticiones concurrentes con 401 provocan UNA sola renovación', async () => {
    expiredSession();
    await Promise.all([session.restore(), session.restore(), session.restore()]);

    expect(count('POST /auth/refresh')).toBe(1);
    expect(session.isAuthenticated()).toBe(true);
  });

  it('si la renovación falla queda anónimo, sin bucles de refresco', async () => {
    expiredSession(() => failure('Refresco inválido', 401));
    await session.restore();

    expect(session.isAuthenticated()).toBe(false);
    expect(session.restored()).toBe(true);
    expect(count('POST /auth/refresh')).toBe(1);
  });

  it('el token de la app se pide de nuevo tras renovar la sesión caducada', async () => {
    expiredSession();
    await session.restore();
    fetchMock.mockClear();
    let first = true;
    const previous = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
      if (String(url).endsWith('/auth/app-token') && first) {
        first = false;
        return failure('Sesión caducada', 401);
      }
      return previous(url, init);
    });

    await expect(session.getToken()).resolves.toBe('renovado');
    expect(count('POST /auth/refresh')).toBe(1);
    expect(count('POST /auth/app-token')).toBe(2);
  });

  it('un 401 de login (credenciales) no intenta renovar la sesión', async () => {
    expiredSession();
    await expect(session.login('ana@example.com', 'mala')).rejects.toMatchObject({ status: 401 });
    expect(count('POST /auth/refresh')).toBe(0);
  });
});
