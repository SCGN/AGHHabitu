import { TestBed } from '@angular/core/testing';
import { ConfigService } from './config.service';
import { IamSession } from './session';

const PROXY_API = 'https://proxy.test/api/v1';
const ACTIVE = 'https://p1.test';
const profile = { id: 'u1', email: 'ana@example.com', displayName: 'Ana', isOwner: false, emailVerified: true, accounts: [{ id: 'acc-1', name: 'Ana', role: 'admin', isPrimary: true }] };
const session = { accessToken: 'tok-1', expiresIn: 900, activeAccountId: 'acc-1', user: profile };

describe('IamSession con AGHFailover', () => {
  const fetchMock = vi.fn();
  let iam: IamSession;
  const urls = () => fetchMock.mock.calls.map(([url]) => String(url));
  const init = (index: number) => fetchMock.mock.calls[index]![1] as RequestInit;

  beforeEach(async () => {
    fetchMock.mockReset();
    localStorage.clear();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).endsWith('config.json')) return new Response(JSON.stringify({ apiUrl: PROXY_API, appKey: 'app', hostOrigin: '', failoverApp: 'aghapp' }));
      if (String(url).includes('/active-server')) return new Response(JSON.stringify({ baseUrl: ACTIVE }));
      return new Response(JSON.stringify({ data: session }), { status: 200 });
    });
    TestBed.configureTestingModule({});
    await TestBed.inject(ConfigService).load();
    iam = TestBed.inject(IamSession);
    fetchMock.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('el login va directo al backend activo con cookies', async () => {
    await iam.login('ana@example.com', 'x'.repeat(12), true);
    const call = urls().indexOf(`${ACTIVE}/api/v1/auth/login`);
    expect(call).toBeGreaterThanOrEqual(0);
    expect(init(call).credentials).toBe('include');
  });

  it('el resto de llamadas van por el proxy con la clave de la app y sin credenciales', async () => {
    await iam.login('ana@example.com', 'x'.repeat(12), true);
    fetchMock.mockClear();
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ data: { ok: true } }), { status: 200 }));
    await iam.request('/projects', { auth: true });
    expect(urls()).toEqual([`${PROXY_API}/projects`]);
    expect(init(0).credentials).toBe('omit');
    expect((init(0).headers as Record<string, string>)['X-Failover-App']).toBe('aghapp');
  });
});
