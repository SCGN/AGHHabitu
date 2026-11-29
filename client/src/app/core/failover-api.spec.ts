import { TestBed } from '@angular/core/testing';
import { ConfigService } from './config.service';
import { FailoverApi } from './failover-api';

const PROXY_API = 'https://proxy.test/api/v1';
const discovery = (baseUrl: string) => new Response(JSON.stringify({ baseUrl }), { status: 200 });

describe('FailoverApi', () => {
  const fetchMock = vi.fn();
  let api: FailoverApi;
  let config: ConfigService;

  const load = async (extra: object = {}) => {
    fetchMock.mockImplementation(async (url: string) =>
      String(url).endsWith('config.json') ? new Response(JSON.stringify({ apiUrl: PROXY_API, appKey: 'app', hostOrigin: '', ...extra })) : new Response('{}', { status: 404 }),
    );
    await config.load();
  };
  const discoveryCalls = () => fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.includes('/active-server'));

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    TestBed.configureTestingModule({});
    config = TestBed.inject(ConfigService);
    api = TestBed.inject(FailoverApi);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sin failoverApp está desactivado: sin cabecera y la base de /auth es la apiUrl', async () => {
    await load();
    expect(api.enabled).toBe(false);
    expect(api.headers()).toEqual({});
    expect(await api.authBase()).toBe(PROXY_API);
    expect(discoveryCalls()).toEqual([]);
  });

  it('con failoverApp envía X-Failover-App', async () => {
    await load({ failoverApp: 'aghapp' });
    expect(api.enabled).toBe(true);
    expect(api.headers()).toEqual({ 'X-Failover-App': 'aghapp' });
  });

  it('la base de /auth es el backend activo de Discovery con la ruta de la API, y se cachea', async () => {
    await load({ failoverApp: 'aghapp' });
    fetchMock.mockImplementation(async () => discovery('https://p1.test/'));
    expect(await api.authBase()).toBe('https://p1.test/api/v1');
    expect(await api.authBase()).toBe('https://p1.test/api/v1');
    expect(discoveryCalls()).toEqual(['https://proxy.test/api/v1/active-server?app=aghapp']);
  });

  it('prueba las instancias de Discovery configuradas por orden', async () => {
    await load({ failoverApp: 'aghapp', failoverDiscovery: ['https://a.test', 'https://b.test/'] });
    fetchMock.mockImplementation(async (url: string) => (String(url).startsWith('https://a.test') ? new Response('{}', { status: 503 }) : discovery('https://p2.test')));
    expect(await api.authBase()).toBe('https://p2.test/api/v1');
    expect(discoveryCalls()).toEqual(['https://a.test/api/v1/active-server?app=aghapp', 'https://b.test/api/v1/active-server?app=aghapp']);
  });

  it('si Discovery no responde y no hay valor previo usa la apiUrl (el proxy)', async () => {
    await load({ failoverApp: 'aghapp' });
    fetchMock.mockRejectedValue(new TypeError('sin red'));
    expect(await api.authBase()).toBe(PROXY_API);
  });

  it('ignora instancias de Discovery que no son http(s)', async () => {
    await load({ failoverApp: 'aghapp', failoverDiscovery: ['javascript:alert(1)', 'https://a.test'] });
    expect(config.config().failoverDiscovery).toEqual(['https://a.test']);
  });
});
