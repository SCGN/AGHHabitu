import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { Harness, bootstrap } from '../../test/harness';

const PASSWORD = 'una-contraseña-larga-y-buena'; // secret-guard: allow
const realFetch = globalThis.fetch;

type Cookie = { name: string; httpOnly?: boolean; secure?: boolean; sameSite?: string };

describe('AGHFailover: cookie SameSite=None, CSRF y estado para el Owner (integración con PostgreSQL real)', () => {
  let h: Harness;
  let refreshCookieName: string;
  const post = (url: string, payload: object, headers: Record<string, string> = {}) => h.app.inject({ method: 'POST', url, payload, headers });

  async function signUp(email: string): Promise<{ accessToken: string; cookies: Cookie[] }> {
    assert.equal((await post('/api/v1/auth/register', { email, password: PASSWORD, displayName: 'Persona', acceptTerms: true })).statusCode, 202);
    const token = new URL(/https?:\/\/\S+/.exec(h.mailer.sent.at(-1)!.text)![0]).searchParams.get('token')!;
    assert.equal((await post('/api/v1/auth/verify-email', { token })).statusCode, 200);
    const login = await post('/api/v1/auth/login', { email, password: PASSWORD, remember: true });
    assert.equal(login.statusCode, 200, login.body);
    return { accessToken: login.json().data.accessToken, cookies: login.cookies as Cookie[] };
  }

  before(async () => {
    Object.assign(process.env, {
      COOKIE_SAMESITE: 'none',
      FAILOVER_PROXY_URL: 'https://proxy.test',
      FAILOVER_DB_CLUSTER: 'cluster-de-pruebas',
      FAILOVER_NODE_NAME: 'NAS',
      IAM_OWNER_EMAIL: 'ana@example.com',
    });
    globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      const url = String(input);
      if (url.includes('/api/v1/active-server')) return Response.json({ app: 'AGHHabitu', activeServerId: 's1', serverName: 'P1', baseUrl: 'https://p1.test', host: 'p1.test', port: 443, servers: [] });
      if (url.includes('/api/v1/active-database')) return Response.json({ cluster: 'cluster-de-pruebas', database: 'bd', activeNode: { name: 'AGH', host: 'nas.test', port: 5434 }, standbys: [] });
      return realFetch(input, init);
    }) as typeof fetch;
    h = await bootstrap();
    ({ REFRESH_COOKIE: refreshCookieName } = await import('./iam.routes.js'));
  });
  after(async () => {
    globalThis.fetch = realFetch;
    await h.stop();
  });

  let ownerLogin: Promise<{ accessToken: string; cookies: Cookie[] }> | undefined;
  const ownerSession = () => (ownerLogin ??= signUp('ana@example.com'));

  test('la cookie de refresco es SameSite=None, Secure y HttpOnly', async () => {
    const { cookies } = await ownerSession();
    const cookie = cookies.find((c) => c.name === refreshCookieName)!;
    assert.equal(cookie.sameSite, 'None');
    assert.equal(cookie.secure, true);
    assert.equal(cookie.httpOnly, true);
  });

  test('una escritura de acceso desde un origen no permitido se rechaza (CSRF)', async () => {
    const res = await post('/api/v1/auth/refresh', {}, { origin: 'https://sitio-ajeno.test', cookie: `${refreshCookieName}=abc` });
    assert.equal(res.statusCode, 403);
  });

  test('el estado de AGHFailover solo lo ve el Owner', async () => {
    const member = await signUp('bob@example.com');
    const get = (token?: string) => h.app.inject({ method: 'GET', url: '/api/v1/admin/failover-status', headers: token ? { authorization: `Bearer ${token}` } : undefined });
    assert.equal((await get()).statusCode, 401);
    assert.equal((await get(member.accessToken)).statusCode, 403);
  });

  test('el Owner ve el servidor de aplicación, la base activa y la base realmente conectada', async () => {
    const { accessToken } = await ownerSession();
    const res = await h.app.inject({ method: 'GET', url: '/api/v1/admin/failover-status', headers: { authorization: `Bearer ${accessToken}` } });
    assert.equal(res.statusCode, 200, res.body);
    const { data } = res.json();
    assert.equal(data.enabled, true);
    assert.equal(data.node.name, 'NAS');
    assert.equal(data.app.activeServerName, 'P1');
    assert.equal(data.database.activeNode.name, 'AGH');
    assert.equal(typeof data.connected.database, 'string');
    assert.equal(data.connected.readOnly, false);
  });
});
