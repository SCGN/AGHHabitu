import { TestBed } from '@angular/core/testing';
import { ConfigService } from './config.service';
import { FailoverApi } from './failover-api';
import { IamSession } from './session';

const PROXY = 'https://proxy.example/api/v1';
const config = {
  apiUrl: PROXY,
  failoverApp: 'app-key',
  failoverDiscovery: ['https://discovery.example'],
  failoverEmergency: ['https://emergency.example'],
};
const ok = (data: unknown) => new Response(JSON.stringify({ data }));

describe('AGHFailover en el cliente', () => {
  const fetchMock = vi.fn();

  const load = async (loaded: object) => {
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify(loaded)));
    await TestBed.inject(ConfigService).load();
  };

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    localStorage.clear();
    TestBed.configureTestingModule({});
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sin failoverApp no se activa y /auth usa apiUrl', async () => {
    await load({ apiUrl: PROXY });
    const failover = TestBed.inject(FailoverApi);
    expect(failover.enabled).toBe(false);
    expect(await failover.activeBase()).toBe(PROXY);
  });

  it('con failoverApp resuelve la base de la API por Discovery', async () => {
    await load(config);
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ baseUrl: 'https://active.example/' })));
    const failover = TestBed.inject(FailoverApi);
    expect(await failover.activeBase()).toBe('https://active.example/api/v1');
    expect(String(fetchMock.mock.calls[1][0])).toBe('https://discovery.example/api/v1/active-server?app=app-key');
  });

  it('consulta Discovery en paralelo: una instancia lenta no retrasa a la que responde', async () => {
    await load({ ...config, failoverDiscovery: ['https://slow.example', 'https://fast.example'] });
    fetchMock.mockImplementation((url: string) =>
      String(url).startsWith('https://slow.example') ? new Promise<Response>(() => undefined) : Promise.resolve(new Response(JSON.stringify({ baseUrl: 'https://active.example' }))),
    );
    expect(await TestBed.inject(FailoverApi).activeBase()).toBe('https://active.example/api/v1');
  });

  it('si Discovery no responde usa el backend de emergencia', async () => {
    await load(config);
    fetchMock.mockImplementationOnce(async () => {
      throw new Error('offline');
    });
    expect(await TestBed.inject(FailoverApi).activeBase()).toBe('https://emergency.example/api/v1');
  });

  it('IamSession: con AGHFailover toda la API va directa al backend activo; /auth con cookie y el resto sin credenciales ni cabecera de proxy', async () => {
    await load(config);
    const session = TestBed.inject(IamSession);
    fetchMock.mockImplementation(async (url: string) => (String(url).includes('active-server') ? new Response(JSON.stringify({ baseUrl: 'https://active.example' })) : ok({ ok: true })));
    await session.request('/ping');
    await session.request('/auth/login', { method: 'POST', body: '{}' });
    const [ping, login] = fetchMock.mock.calls.filter(([url]) => !String(url).includes('active-server') && String(url) !== 'config.json');
    expect(String(ping[0])).toBe('https://active.example/api/v1/ping');
    expect(ping[1]).toMatchObject({ credentials: 'omit' });
    expect((ping[1] as RequestInit).headers).not.toHaveProperty('X-Failover-App');
    expect(String(login[0])).toBe('https://active.example/api/v1/auth/login');
    expect(login[1]).toMatchObject({ credentials: 'include' });
  });

  describe('con el backend activo caído', () => {
    const ACTIVE = 'https://active.example/api/v1';
    const EMERGENCY = 'https://emergency.example/api/v1';
    const route = (handlers: { active?: () => Response | Promise<Response>; emergency?: () => Response | Promise<Response>; discovery?: () => Response | Promise<Response> }) =>
      fetchMock.mockImplementation(async (url: string) => {
        const target = String(url);
        if (target.includes('active-server')) return handlers.discovery ? handlers.discovery() : new Response(JSON.stringify({ baseUrl: 'https://active.example' }));
        if (target.startsWith(ACTIVE)) return handlers.active!();
        if (target.startsWith(EMERGENCY)) return handlers.emergency!();
        throw new Error(`URL inesperada ${target}`);
      });
    const down = () => {
      throw new TypeError('Failed to fetch');
    };

    it('una lectura cuyo backend activo no conecta pasa al backend de emergencia', async () => {
      await load(config);
      route({ active: down, emergency: () => ok({ pong: true }) });
      const failover = TestBed.inject(FailoverApi);
      const response = await failover.fetch((base) => `${base}/ping`);
      expect(await response.json()).toEqual({ data: { pong: true } });
      expect(await failover.activeBase()).toBe(EMERGENCY);
    });

    it('un backend caído queda descartado aunque Discovery (desfasado) lo siga indicando', async () => {
      await load(config);
      route({ active: down, emergency: () => ok({}) });
      const failover = TestBed.inject(FailoverApi);
      expect(await failover.activeBase()).toBe(ACTIVE);
      failover.reportFailure(ACTIVE);
      expect(await failover.activeBase()).toBe(EMERGENCY);
    });

    it('si Discovery deja de responder no se vuelve al último backend conocido cuando ese backend ha fallado', async () => {
      await load(config);
      route({ active: down, emergency: () => ok({}) });
      const failover = TestBed.inject(FailoverApi);
      expect(await failover.activeBase()).toBe(ACTIVE);
      failover.reportFailure(ACTIVE);
      route({ active: down, emergency: () => ok({}), discovery: down });
      expect(await failover.activeBase()).toBe(EMERGENCY);
    });

    it('una lectura con 503 se reintenta en el siguiente backend; una escritura con 503 no', async () => {
      await load(config);
      route({ active: () => new Response('{}', { status: 503 }), emergency: () => ok({ ok: true }) });
      const failover = TestBed.inject(FailoverApi);
      expect((await failover.fetch((base) => `${base}/lista`)).status).toBe(200);

      TestBed.resetTestingModule();
      await load(config);
      route({ active: () => new Response('{}', { status: 503 }), emergency: () => ok({ ok: true }) });
      const write = await TestBed.inject(FailoverApi).fetch((base) => `${base}/crear`, { method: 'POST', body: '{}' });
      expect(write.status).toBe(503);
    });

    it('una escritura sí se reintenta si la conexión ni siquiera se establece', async () => {
      await load(config);
      route({ active: down, emergency: () => ok({ created: true }) });
      const response = await TestBed.inject(FailoverApi).fetch((base) => `${base}/crear`, { method: 'POST', body: '{}' });
      expect(await response.json()).toEqual({ data: { created: true } });
    });

    it('si no queda ningún candidato propaga el fallo de conexión', async () => {
      await load({ ...config, failoverEmergency: [] });
      route({ active: down });
      await expect(TestBed.inject(FailoverApi).fetch((base) => `${base}/ping`)).rejects.toThrow('Failed to fetch');
    });

    it('IamSession: la renovación de sesión también pasa al backend de emergencia', async () => {
      await load(config);
      route({ active: down, emergency: () => new Response('{}', { status: 401 }) });
      expect(await (TestBed.inject(IamSession) as unknown as { renewSession(): Promise<boolean> }).renewSession()).toBe(false);
      const urls = fetchMock.mock.calls.map(([url]) => String(url));
      expect(urls).toContain(`${ACTIVE}/auth/refresh`);
      expect(urls).toContain(`${EMERGENCY}/auth/refresh`);
    });
  });
});

describe('AGHFailover: camino recordado', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    localStorage.clear();
    TestBed.configureTestingModule({});
  });
  afterEach(() => vi.unstubAllGlobals());

  const configure = async () => {
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify(config)));
    await TestBed.inject(ConfigService).load();
  };

  it('usa al instante el backend recordado y confirma con Discovery en segundo plano', async () => {
    await configure();
    localStorage.setItem('gradualhq.failover', JSON.stringify({ key: `app-key|${PROXY}`, base: 'https://recordado.example/api/v1', at: Date.now() }));
    fetchMock.mockImplementation(() => new Promise(() => undefined));
    expect(await TestBed.inject(FailoverApi).activeBase()).toBe('https://recordado.example/api/v1');
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/active-server'))).toBe(true);
  });

  it('guarda el backend que Discovery da por activo', async () => {
    await configure();
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ baseUrl: 'https://active.example' })));
    await TestBed.inject(FailoverApi).activeBase();
    expect(JSON.parse(localStorage.getItem('gradualhq.failover')!).base).toBe('https://active.example/api/v1');
  });

  it('un camino caducado no se usa y uno que falla se olvida', async () => {
    await configure();
    localStorage.setItem('gradualhq.failover', JSON.stringify({ key: `app-key|${PROXY}`, base: 'https://viejo.example/api/v1', at: Date.now() - 13 * 60 * 60_000 }));
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ baseUrl: 'https://nuevo.example' })));
    const failover = TestBed.inject(FailoverApi);
    expect(await failover.activeBase()).toBe('https://nuevo.example/api/v1');
    failover.reportFailure('https://nuevo.example/api/v1');
    expect(localStorage.getItem('gradualhq.failover')).toBeNull();
  });
});
