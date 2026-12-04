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
    expect(failover.headers()).toEqual({});
    expect(await failover.authBase()).toBe(PROXY);
  });

  it('con failoverApp envía X-Failover-App y resuelve /auth por Discovery', async () => {
    await load(config);
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ baseUrl: 'https://active.example/' })));
    const failover = TestBed.inject(FailoverApi);
    expect(failover.headers()).toEqual({ 'X-Failover-App': 'app-key' });
    expect(await failover.authBase()).toBe('https://active.example/api/v1');
    expect(String(fetchMock.mock.calls[1][0])).toBe('https://discovery.example/api/v1/active-server?app=app-key');
  });

  it('consulta Discovery en paralelo: una instancia lenta no retrasa a la que responde', async () => {
    await load({ ...config, failoverDiscovery: ['https://slow.example', 'https://fast.example'] });
    fetchMock.mockImplementation((url: string) =>
      String(url).startsWith('https://slow.example') ? new Promise<Response>(() => undefined) : Promise.resolve(new Response(JSON.stringify({ baseUrl: 'https://active.example' }))),
    );
    expect(await TestBed.inject(FailoverApi).authBase()).toBe('https://active.example/api/v1');
  });

  it('si Discovery no responde usa el backend de emergencia', async () => {
    await load(config);
    fetchMock.mockImplementationOnce(async () => {
      throw new Error('offline');
    });
    expect(await TestBed.inject(FailoverApi).authBase()).toBe('https://emergency.example/api/v1');
  });

  it('IamSession: la API va por el proxy con cabecera y sin credenciales; /auth directo al backend activo con cookie', async () => {
    await load(config);
    const session = TestBed.inject(IamSession);
    fetchMock.mockImplementation(async (url: string) => (String(url).includes('active-server') ? new Response(JSON.stringify({ baseUrl: 'https://active.example' })) : ok({ ok: true })));
    await session.request('/ping');
    await session.request('/auth/login', { method: 'POST', body: '{}' });
    const [ping, login] = fetchMock.mock.calls.filter(([url]) => !String(url).includes('active-server') && String(url) !== 'config.json');
    expect(String(ping[0])).toBe(`${PROXY}/ping`);
    expect(ping[1]).toMatchObject({ credentials: 'omit', headers: { 'X-Failover-App': 'app-key' } });
    expect(String(login[0])).toBe('https://active.example/api/v1/auth/login');
    expect(login[1]).toMatchObject({ credentials: 'include' });
    expect((login[1] as RequestInit).headers).not.toHaveProperty('X-Failover-App');
  });
});
