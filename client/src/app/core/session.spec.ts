import { TestBed } from '@angular/core/testing';
import { ConfigService } from './config.service';
import { AuthError, IamSession } from './session';

const API = 'http://localhost:3003/api/v1';
const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });
const failure = (message: string, status: number, code?: string) => new Response(JSON.stringify({ error: { message, code } }), { status });

const ACCOUNT = { id: 'acc-1', name: 'Ana', role: 'admin', isPrimary: true };
const OTHER = { id: 'acc-2', name: 'Equipo', role: 'viewer', isPrimary: false };
const user = (accounts = [ACCOUNT, OTHER], isOwner = false) => ({ id: 'u1', email: 'ana@example.com', displayName: 'Ana', isOwner, emailVerified: true, accounts });
const sessionBody = (accessToken = 'tok-1', activeAccountId = 'acc-1', accounts = [ACCOUNT, OTHER]) => ({ accessToken, expiresIn: 900, activeAccountId, user: user(accounts) });

describe('IamSession: identidad propia', () => {
  const fetchMock = vi.fn();
  let session: IamSession;
  const keyOf = (url: string, init?: RequestInit) => `${init?.method ?? 'GET'} ${url.replace(API, '')}`;
  const calls = () => fetchMock.mock.calls.map(([url, init]) => keyOf(String(url), init));
  const count = (key: string) => calls().filter((c) => c === key).length;
  const route = (handlers: Record<string, (init: RequestInit) => Response>) =>
    fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => handlers[keyOf(url, init)]?.(init) ?? failure('no encontrado', 404));

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({});
    session = TestBed.inject(IamSession);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('login envía las credenciales con cookies, guarda el token solo en memoria y deja la cuenta activa', async () => {
    route({ 'POST /auth/login': () => json(sessionBody()) });
    await session.login('ana@example.com', 'x'.repeat(12), false);

    const [, init] = fetchMock.mock.calls[0]!;
    expect(init.credentials).toBe('include');
    expect(JSON.parse(init.body)).toEqual({ email: 'ana@example.com', password: 'x'.repeat(12), remember: false, refreshInBody: false });
    expect(session.isAuthenticated()).toBe(true);
    expect(session.orgSlug).toBe('acc-1');
    expect(session.role).toBe('admin');
    expect(session.capabilities).toBeUndefined();
    expect(await session.getToken()).toBe('tok-1');
    expect(JSON.stringify(localStorage)).not.toContain('tok-1');
  });

  it('login con segundo factor devuelve el desafío SIN abrir sesión; completeMfa la abre', async () => {
    route({
      'POST /auth/login': () => json({ mfaRequired: true, challenge: 'desafio' }),
      'POST /auth/login/mfa': (init) => (JSON.parse(String(init.body)).code === '123456' ? json(sessionBody('tok-mfa')) : failure('El código no es correcto', 401, 'MFA_CODE_INVALID')),
    });
    expect(await session.login('a@b.co', 'x'.repeat(12))).toEqual({ mfaRequired: true, challenge: 'desafio' });
    expect(session.isAuthenticated()).toBe(false);
    await expect(session.completeMfa('desafio', '000000')).rejects.toMatchObject({ code: 'MFA_CODE_INVALID' });
    expect(session.isAuthenticated()).toBe(false);
    await session.completeMfa('desafio', '123456');
    expect(session.isAuthenticated()).toBe(true);
    expect(await session.getToken()).toBe('tok-mfa');
  });

  it('credenciales erróneas lanzan AuthError con el mensaje y el código del servidor y no autentican', async () => {
    route({ 'POST /auth/login': () => failure('Correo o contraseña incorrectos', 401, 'INVALID_CREDENTIALS') });
    await expect(session.login('a@b.co', 'mala')).rejects.toMatchObject({ message: 'Correo o contraseña incorrectos', status: 401, code: 'INVALID_CREDENTIALS' });
    await expect(session.login('a@b.co', 'mala')).rejects.toBeInstanceOf(AuthError);
    expect(session.isAuthenticated()).toBe(false);
  });

  it('un usuario sin ninguna cuenta no entra', async () => {
    route({ 'POST /auth/login': () => json({ ...sessionBody(), activeAccountId: null, user: user([]) }) });
    await expect(session.login('a@b.co', 'x'.repeat(12))).rejects.toBeInstanceOf(AuthError);
    expect(session.isAuthenticated()).toBe(false);
  });

  it('el rol de la cuenta define las capacidades; el Owner tiene rol owner', async () => {
    route({ 'POST /auth/login': () => json(sessionBody('t', 'acc-2')) });
    await session.login('a@b.co', 'x'.repeat(12));
    expect(session.role).toBe('viewer');
    expect(session.capabilities).toEqual(['page.view']);

    route({ 'POST /auth/login': () => json({ ...sessionBody(), user: user([ACCOUNT], true) }) });
    await session.login('a@b.co', 'x'.repeat(12));
    expect(session.role).toBe('owner');
  });

  it('loginWithGoogle envía el código al servidor y abre la sesión', async () => {
    route({ 'POST /auth/google': () => json(sessionBody('con-google')) });
    await session.loginWithGoogle('codigo-de-google');
    expect(session.isAuthenticated()).toBe(true);
    expect(await session.getToken()).toBe('con-google');
    const call = fetchMock.mock.calls.find((c) => String(c[0]).endsWith('/auth/google'))!;
    expect(JSON.parse(String((call[1] as RequestInit).body))).toEqual({ code: 'codigo-de-google', remember: true, refreshInBody: true });
  });

  it('sesión recordada: guarda el refresh de respaldo, lo envía al renovar y lo borra al cerrar sesión', async () => {
    route({
      'POST /auth/login': () => json({ ...sessionBody(), refreshToken: 'refresh-respaldo-0123456789' }),
      'POST /auth/refresh': () => json({ ...sessionBody('renovado'), refreshToken: 'refresh-rotado-0123456789' }),
      'POST /auth/logout': () => new Response(null, { status: 204 }),
    });
    await session.login('ana@example.com', 'x'.repeat(12), true);
    expect(localStorage.getItem('aghhabitu.refresh')).toBe('refresh-respaldo-0123456789');

    await (session as unknown as { renewSession(): Promise<boolean> }).renewSession();
    const refresh = fetchMock.mock.calls.find((c) => String(c[0]).endsWith('/auth/refresh'))!;
    expect(JSON.parse(String((refresh[1] as RequestInit).body))).toEqual({ refreshInBody: true, refreshToken: 'refresh-respaldo-0123456789' });
    expect(localStorage.getItem('aghhabitu.refresh')).toBe('refresh-rotado-0123456789');

    await session.logout();
    expect(localStorage.getItem('aghhabitu.refresh')).toBeNull();
  });

  it('restore() renueva con la cookie de refresh; sin ella queda anónimo pero marca la comprobación', async () => {
    localStorage.setItem('aghhabitu.session', '1');
    route({ 'POST /auth/refresh': () => json(sessionBody('restaurado')) });
    await session.restore();
    expect(session.isAuthenticated()).toBe(true);
    expect(session.restored()).toBe(true);
    expect(await session.getToken()).toBe('restaurado');

    TestBed.resetTestingModule();
    route({ 'POST /auth/refresh': () => failure('Sesión no válida', 401) });
    const anonymous = TestBed.inject(IamSession);
    await anonymous.restore();
    expect(localStorage.getItem('aghhabitu.session')).toBeNull();
    const calls = fetchMock.mock.calls.length;
    TestBed.resetTestingModule();
    await TestBed.inject(IamSession).restore();
    expect(fetchMock.mock.calls.length).toBe(calls);
    expect(anonymous.isAuthenticated()).toBe(false);
    expect(anonymous.restored()).toBe(true);
  });


  it('un fallo transitorio del servidor al renovar (5xx) se reintenta y no borra la marca de sesión; solo un 401 la borra', async () => {
    vi.useFakeTimers();
    try {
      localStorage.setItem('aghhabitu.session', '1');
      let attempts = 0;
      route({ 'POST /auth/refresh': () => (++attempts < 3 ? failure('no disponible', 503) : json(sessionBody('tras-reintento'))) });
      const restoring = session.restore();
      await vi.advanceTimersByTimeAsync(5000);
      await restoring;
      expect(attempts).toBe(3);
      expect(session.isAuthenticated()).toBe(true);

      TestBed.resetTestingModule();
      route({ 'POST /auth/refresh': () => failure('no disponible', 503) });
      const down = TestBed.inject(IamSession);
      const failing = down.restore();
      await vi.advanceTimersByTimeAsync(5000);
      await failing;
      expect(down.isAuthenticated()).toBe(false);
      expect(localStorage.getItem('aghhabitu.session')).toBe('1');

      TestBed.resetTestingModule();
      route({ 'POST /auth/refresh': () => failure('Sesión no válida', 401) });
      await TestBed.inject(IamSession).restore();
      expect(localStorage.getItem('aghhabitu.session')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
  it('getToken renueva cuando al token le quedan menos de 60 s y reutiliza mientras sirva', async () => {
    let n = 0;
    route({
      'POST /auth/login': () => json({ ...sessionBody('t0'), expiresIn: 30 }),
      'POST /auth/refresh': () => json(sessionBody(`t${++n}`)),
    });
    await session.login('a@b.co', 'x'.repeat(12));
    expect(await session.getToken()).toBe('t1');
    expect(await session.getToken()).toBe('t1');
    expect(count('POST /auth/refresh')).toBe(1);
  });

  it('peticiones simultáneas con el token caducado comparten UNA sola renovación (el refresh rota en cada uso)', async () => {
    route({ 'POST /auth/login': () => json({ ...sessionBody('t0'), expiresIn: 1 }), 'POST /auth/refresh': () => json(sessionBody('nuevo')) });
    await session.login('a@b.co', 'x'.repeat(12));
    const tokens = await Promise.all([session.getToken(), session.getToken(), session.getToken()]);
    expect(tokens).toEqual(['nuevo', 'nuevo', 'nuevo']);
    expect(count('POST /auth/refresh')).toBe(1);
  });

  it('ante un 401 con token se renueva y se reintenta una sola vez', async () => {
    let first = true;
    route({
      'POST /auth/login': () => json(sessionBody('viejo')),
      'POST /auth/refresh': () => json(sessionBody('fresco')),
      'GET /auth/preferences': () => (first ? ((first = false), failure('caducado', 401)) : json({ theme: 'dark' })),
    });
    await session.login('a@b.co', 'x'.repeat(12));
    expect(await session.request('/auth/preferences', { auth: true })).toEqual({ theme: 'dark' });
    expect(count('GET /auth/preferences')).toBe(2);
    expect(count('POST /auth/refresh')).toBe(1);
  });

  it('si la renovación falla la sesión se cierra y el error llega al llamante', async () => {
    route({ 'POST /auth/login': () => json({ ...sessionBody('viejo'), expiresIn: 1 }), 'POST /auth/refresh': () => failure('Sesión no válida', 401) });
    await session.login('a@b.co', 'x'.repeat(12));
    await expect(session.getToken()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    expect(session.isAuthenticated()).toBe(false);
  });

  it('selectAccount cambia de cuenta con el servidor, recuerda la elección y cambia el rol', async () => {
    route({
      'POST /auth/login': () => json(sessionBody()),
      'POST /auth/switch-account': (init) => json({ accessToken: 'tok-2', expiresIn: 900, activeAccountId: JSON.parse(String(init.body)).accountId, user: user() }),
    });
    await session.login('a@b.co', 'x'.repeat(12));
    await session.selectAccount('acc-2');
    expect(session.orgSlug).toBe('acc-2');
    expect(session.role).toBe('viewer');
    expect(await session.getToken()).toBe('tok-2');
    expect(localStorage.getItem('aghhabitu.account')).toBe('acc-2');
    await session.selectAccount('acc-2');
    expect(count('POST /auth/switch-account')).toBe(1);
  });

  it('logout avisa al servidor y limpia la sesión aunque falle', async () => {
    route({ 'POST /auth/login': () => json(sessionBody()), 'POST /auth/logout': () => failure('error', 500) });
    await session.login('a@b.co', 'x'.repeat(12));
    await expect(session.logout()).rejects.toBeInstanceOf(AuthError);
    expect(session.isAuthenticated()).toBe(false);
  });

  it('registro, confirmación, olvido y restablecimiento llaman a sus rutas con el cuerpo esperado', async () => {
    route({
      'POST /auth/register': () => json({ message: 'ok' }, 202),
      'POST /auth/verify-email': () => json({ verified: true }),
      'POST /auth/forgot-password': () => json({}, 202),
      'POST /auth/reset-password': () => json({ reset: true }),
    });
    await session.register({ email: 'a@b.co', password: 'x'.repeat(12), displayName: 'Ana' });
    await session.verifyEmail('tok');
    await session.forgotPassword('a@b.co');
    await session.resetPassword('tok', 'y'.repeat(12));
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
    expect(bodies[0]).toEqual({ email: 'a@b.co', password: 'x'.repeat(12), displayName: 'Ana', acceptTerms: true });
    expect(bodies[1]).toEqual({ token: 'tok' });
    expect(bodies[3]).toEqual({ token: 'tok', password: 'y'.repeat(12) });
  });
});

describe('ConfigService', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lee config.json y quita barras finales', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ apiUrl: 'https://docs.acme.io/api/v1//' }))));
    const config = TestBed.inject(ConfigService);
    await config.load();
    expect(config.config()).toEqual({ apiUrl: 'https://docs.acme.io/api/v1', appKey: 'gradualhq-habitu', hostOrigin: 'http://localhost:4200', failoverDiscovery: [], failoverEmergency: [] });
  });

  it('si falta o falla config.json usa los valores por defecto', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('offline');
    }));
    const config = TestBed.inject(ConfigService);
    await config.load();
    expect(config.config().apiUrl).toBe('http://localhost:3003/api/v1');
  });

  it('las claves del host (gradualhqApiUrl, googleClientId) ya no se leen', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ gradualhqApiUrl: 'https://x/api/v1', googleClientId: 'x' }))));
    const config = TestBed.inject(ConfigService);
    await config.load();
    expect(Object.keys(config.config()).sort()).toEqual(['apiUrl', 'appKey', 'failoverApp', 'failoverDiscovery', 'failoverEmergency', 'hostOrigin']);
  });
});

describe('IamSession: traspaso de sesión desde GradualHQ', () => {
  const fetchMock = vi.fn();
  let session: IamSession;
  const calls = () => fetchMock.mock.calls.map(([url, init]) => `${(init as RequestInit | undefined)?.method ?? 'GET'} ${String(url).replace(API, '')}`);
  const withHandoff = (body: Record<string, unknown> = {}) => ({ ...sessionBody('tok-host', 'acc-2'), params: { mode: 'full' }, ...body });

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    localStorage.clear();
    sessionStorage.clear();
    history.replaceState(null, '', '/');
    TestBed.configureTestingModule({});
    session = TestBed.inject(IamSession);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    history.replaceState(null, '', '/');
  });

  it('acceptHandoff canjea el código en el servidor, deja activa la organización del host y guarda los parámetros', async () => {
    fetchMock.mockResolvedValue(json(withHandoff()));
    localStorage.setItem('aghhabitu.account', 'acc-1');
    await session.acceptHandoff('c'.repeat(30));
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(`${API}/auth/host-handoff`);
    expect(init.credentials).toBe('include');
    expect(JSON.parse(init.body)).toEqual({ code: 'c'.repeat(30), remember: false });
    expect(session.isAuthenticated()).toBe(true);
    expect(session.orgSlug).toBe('acc-2');
    expect(session.hostParams()).toEqual({ mode: 'full' });
    expect(await session.getToken()).toBe('tok-host');
  });

  it('restore consume ?handoff= de la URL (no queda en el historial), entra sin login y no intenta renovar', async () => {
    history.replaceState(null, '', '/?handoff=' + 'k'.repeat(30) + '&org=acme');
    fetchMock.mockResolvedValue(json(withHandoff()));
    await session.restore();
    expect(location.search).toBe('?org=acme');
    expect(calls()).toEqual(['POST /auth/host-handoff']);
    expect(session.isAuthenticated()).toBe(true);
    expect(session.restored()).toBe(true);
  });

  it('un código caducado deja el motivo visible y cae a la renovación normal', async () => {
    history.replaceState(null, '', '/?handoff=' + 'z'.repeat(30));
    localStorage.setItem('aghhabitu.session', '1');
    fetchMock.mockImplementation(async (url: string) => (String(url).endsWith('/auth/host-handoff') ? failure('El enlace de acceso ha caducado', 401, 'HANDOFF_INVALID') : failure('sin sesión', 401)));
    await session.restore();
    expect(session.isAuthenticated()).toBe(false);
    expect(session.handoffError()).toBe('El enlace de acceso ha caducado');
    expect(session.restored()).toBe(true);
  });

  it('sin código ni sesión previa no se llama al servidor', async () => {
    await session.restore();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(session.handoffError()).toBeNull();
  });
});

describe('IamSession: el host manda y la sesión del traspaso es efímera', () => {
  const HOST = 'http://localhost:4200';
  const fetchMock = vi.fn();
  let session: IamSession;
  const handoffBody = (token = 'tok-host') => ({ ...sessionBody(token, 'acc-2'), params: {} });
  const calls = () => fetchMock.mock.calls.map(([url, init]) => `${(init as RequestInit | undefined)?.method ?? 'GET'} ${String(url).replace(API, '')}`);

  /** Simula el iframe: `window.parent` es la propia ventana de la prueba y el «host» contesta a cada petición de traspaso. */
  function embedWithHost(reply: () => unknown) {
    vi.spyOn(session, 'embedded', 'get').mockReturnValue(true);
    vi.spyOn(window, 'postMessage').mockImplementation(((message: { type?: string }) => {
      const data = message?.type === 'gradualhq:handoff-request' ? reply() : undefined;
      if (data) queueMicrotask(() => window.dispatchEvent(new MessageEvent('message', { data, origin: HOST, source: window })));
    }) as never);
  }
  const codeMessage = () => ({ type: 'gradualhq:handoff', code: 'h'.repeat(30), orgSlug: 'acc-2', params: {} });

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    localStorage.clear();
    sessionStorage.clear();
    history.replaceState(null, '', '/');
    TestBed.configureTestingModule({});
    session = TestBed.inject(IamSession);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    history.replaceState(null, '', '/');
  });

  it('el traspaso abre una sesión de navegador (remember=false) y solo marca esta pestaña', async () => {
    fetchMock.mockResolvedValue(json(handoffBody()));
    await session.acceptHandoff('c'.repeat(30));
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body).remember).toBe(false);
    expect(localStorage.getItem('aghhabitu.session')).toBeNull();
    expect(sessionStorage.getItem('aghhabitu.session.handoff')).toBe('1');
  });

  it('una URL directa en otra pestaña tras entrar desde GradualHQ pide login: no hereda la sesión del traspaso', async () => {
    fetchMock.mockResolvedValue(json(handoffBody()));
    await session.acceptHandoff('c'.repeat(30));
    fetchMock.mockClear();
    sessionStorage.clear();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const directTab = TestBed.inject(IamSession);
    await directTab.restore();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(directTab.isAuthenticated()).toBe(false);
  });

  it('el login propio sí es persistente en el dispositivo y no marca el traspaso', async () => {
    fetchMock.mockResolvedValue(json(sessionBody()));
    await session.login('ana@example.com', 'x'.repeat(12), true);
    expect(localStorage.getItem('aghhabitu.session')).toBe('1');
    expect(sessionStorage.getItem('aghhabitu.session.handoff')).toBeNull();
  });

  it('un traspaso posterior sustituye el marcador del login propio (la cookie pasa a ser de sesión)', async () => {
    localStorage.setItem('aghhabitu.session', '1');
    fetchMock.mockResolvedValue(json(handoffBody()));
    await session.acceptHandoff('c'.repeat(30));
    expect(localStorage.getItem('aghhabitu.session')).toBeNull();
  });

  it('en el iframe manda el host: ignora la cookie de otro usuario y canjea el código nuevo', async () => {
    localStorage.setItem('aghhabitu.session', '1');
    embedWithHost(codeMessage);
    fetchMock.mockImplementation(async (url: string) => (String(url).endsWith('/auth/host-handoff') ? json(handoffBody('tok-luis')) : json(sessionBody('tok-ana'))));
    await session.restore();
    expect(calls()).toEqual(['POST /auth/host-handoff']);
    expect(await session.getToken()).toBe('tok-luis');
  });

  it('en el iframe, si el host no responde se usa la cookie propia', async () => {
    vi.useFakeTimers();
    localStorage.setItem('aghhabitu.session', '1');
    embedWithHost(() => undefined);
    fetchMock.mockResolvedValue(json(sessionBody('tok-propio')));
    const restoring = session.restore();
    await vi.advanceTimersByTimeAsync(20_000);
    await restoring;
    expect(calls()).toEqual(['POST /auth/refresh']);
    expect(session.isAuthenticated()).toBe(true);
  });

  it('si la API de la app tarda en responder, el código de la URL se reintenta y abre sesión sin login', async () => {
    vi.useFakeTimers();
    history.replaceState(null, '', '/?handoff=' + 'k'.repeat(30));
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(json(handoffBody()));
    const restoring = session.restore();
    await vi.advanceTimersByTimeAsync(20_000);
    await restoring;
    expect(calls()).toEqual(['POST /auth/host-handoff', 'POST /auth/host-handoff', 'POST /auth/host-handoff']);
    expect(session.isAuthenticated()).toBe(true);
    expect(session.handoffError()).toBeNull();
  });

  it('API caída del todo: mensaje claro (no «Failed to fetch») y sin recurrir a la cookie de otro usuario', async () => {
    vi.useFakeTimers();
    localStorage.setItem('aghhabitu.session', '1');
    embedWithHost(codeMessage);
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const restoring = session.restore();
    await vi.advanceTimersByTimeAsync(10_000);
    await restoring;
    expect(session.isAuthenticated()).toBe(false);
    expect(session.handoffError()).toMatch(/No se pudo contactar con la aplicación/);
    expect(calls().every((c) => c === 'POST /auth/host-handoff')).toBe(true);
  });

  it('si el host responde pero el servidor rechaza el código, se muestra el motivo y no se usa la cookie propia', async () => {
    localStorage.setItem('aghhabitu.session', '1');
    embedWithHost(codeMessage);
    fetchMock.mockResolvedValue(failure('Existe una cuenta sin verificar', 409, 'HANDOFF_ACCOUNT_CONFLICT'));
    await session.restore();
    expect(session.handoffError()).toBe('Existe una cuenta sin verificar');
    expect(calls()).toEqual(['POST /auth/host-handoff']);
  });

  it('retryHandoff vuelve a pedir el acceso y limpia el error cuando funciona', async () => {
    embedWithHost(codeMessage);
    session.handoffError.set('No se pudo contactar con la aplicación.');
    fetchMock.mockResolvedValue(json(handoffBody()));
    expect(await session.retryHandoff()).toBe(true);
    expect(session.handoffError()).toBeNull();
    expect(session.isAuthenticated()).toBe(true);
  });

  it('retryHandoff avisa si GradualHQ no responde', async () => {
    vi.useFakeTimers();
    embedWithHost(() => undefined);
    const retrying = session.retryHandoff();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await retrying).toBe(false);
    expect(session.handoffError()).toMatch(/GradualHQ no ha respondido/);
  });

  it('el cierre de sesión ordenado por GradualHQ revoca la sesión de la app; los mensajes de otro origen se ignoran', async () => {
    vi.spyOn(session, 'embedded', 'get').mockReturnValue(true);
    vi.spyOn(window, 'postMessage').mockImplementation((() => undefined) as never);
    vi.useFakeTimers();
    const restoring = session.restore();
    await vi.advanceTimersByTimeAsync(20_000);
    await restoring;
    vi.useRealTimers();
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    window.dispatchEvent(new MessageEvent('message', { data: { type: 'gradualhq:logout' }, origin: 'https://evil.example', source: window }));
    await Promise.resolve();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(session.hostLogouts()).toBe(0);

    window.dispatchEvent(new MessageEvent('message', { data: { type: 'gradualhq:logout' }, origin: HOST, source: window }));
    await vi.waitFor(() => expect(session.hostLogouts()).toBe(1));
    expect(calls()).toEqual(['POST /auth/logout']);
  });
});
