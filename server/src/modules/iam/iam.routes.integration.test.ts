import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { Harness, bootstrap } from '../../test/harness';

const PASSWORD = 'una-contraseña-larga-y-buena'; // secret-guard: allow
const NEW_PASSWORD = 'nueva-contraseña-muy-larga-1'; // secret-guard: allow
const WRONG_PASSWORD = 'incorrecta-incorrecta-1'; // secret-guard: allow

describe('IAM: API HTTP /api/v1/auth (PostgreSQL real)', () => {
  let h: Harness;
  const post = (url: string, payload?: object, cookie?: string) =>
    h.app.inject({ method: 'POST', url, payload, headers: cookie ? { cookie } : undefined });
  type Cookie = { name: string; value: string; httpOnly?: boolean; sameSite?: string; path?: string; maxAge?: number };
  const refreshCookie = (res: { cookies: object[] }) => (res.cookies as Cookie[]).find((c) => c.name === 'aghhabitu_refresh');
  const mailToken = () => new URL(/https?:\/\/\S+/.exec(h.mailer.sent.at(-1)!.text)![0]).searchParams.get('token')!;

  async function signUp(email: string) {
    const res = await post('/api/v1/auth/register', { email, password: PASSWORD, displayName: 'Ana', acceptTerms: true });
    assert.equal(res.statusCode, 202, res.body);
    assert.equal((await post('/api/v1/auth/verify-email', { token: mailToken() })).statusCode, 200);
  }

  before(async () => {
    h = await bootstrap();
  });
  after(async () => {
    await h.stop();
  });

  test('flujo completo: registro, confirmación, login, me, refresh con cookie y logout', async () => {
    await signUp('ana@example.com');

    const login = await post('/api/v1/auth/login', { email: 'ana@example.com', password: PASSWORD, remember: true });
    assert.equal(login.statusCode, 200, login.body);
    const cookie = refreshCookie(login)!;
    assert.ok(cookie, 'hay cookie de refresh');
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.sameSite, 'Strict');
    assert.equal(cookie.path, '/api/v1/auth');
    assert.ok(cookie.maxAge && cookie.maxAge > 0);
    assert.ok(!login.body.includes(cookie.value), 'el refresh no viaja en el cuerpo');
    const { accessToken, user } = login.json().data;
    assert.equal(user.email, 'ana@example.com');

    const me = await h.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { authorization: `Bearer ${accessToken}` } });
    assert.equal(me.statusCode, 200, me.body);
    assert.equal(me.json().data.accounts[0].role, 'admin');

    const refreshed = await post('/api/v1/auth/refresh', undefined, `aghhabitu_refresh=${cookie.value}`);
    assert.equal(refreshed.statusCode, 200, refreshed.body);
    const rotated = refreshCookie(refreshed)!;
    assert.notEqual(rotated.value, cookie.value);

    const retried = await post('/api/v1/auth/refresh', undefined, `aghhabitu_refresh=${cookie.value}`);
    assert.equal(retried.statusCode, 200, 'un reintento dentro de la ventana de gracia no cierra la sesión');
    assert.equal((await post('/api/v1/auth/refresh', undefined, `aghhabitu_refresh=${rotated.value}`)).statusCode, 200, 'la familia sigue viva');
    const unknown = await post('/api/v1/auth/refresh', undefined, 'aghhabitu_refresh=token-inexistente');
    assert.equal(unknown.statusCode, 401);
    assert.equal(refreshCookie(unknown)?.value, '', 'una sesión inválida sí borra la cookie');
  });

  test('logout borra la cookie y revoca la sesión', async () => {
    await signUp('bea@example.com');
    const login = await post('/api/v1/auth/login', { email: 'bea@example.com', password: PASSWORD });
    const cookie = refreshCookie(login)!;
    const out = await post('/api/v1/auth/logout', undefined, `aghhabitu_refresh=${cookie.value}`);
    assert.equal(out.statusCode, 204);
    assert.equal(refreshCookie(out)?.value, '');
    assert.equal((await post('/api/v1/auth/refresh', undefined, `aghhabitu_refresh=${cookie.value}`)).statusCode, 401);
  });

  test('refresh de respaldo: solo se entrega si se pide y hay «recordarme»; sin cookie renueva con el del cuerpo y lo rota', async () => {
    await signUp('rita@example.com');
    const plain = await post('/api/v1/auth/login', { email: 'rita@example.com', password: PASSWORD, remember: true });
    assert.equal(plain.json().data.refreshToken, undefined, 'por defecto no viaja en el cuerpo');

    const asked = await post('/api/v1/auth/login', { email: 'rita@example.com', password: PASSWORD, remember: true, refreshInBody: true });
    const backup = asked.json().data.refreshToken as string;
    assert.equal(backup, refreshCookie(asked)!.value);

    const sessionOnly = await post('/api/v1/auth/login', { email: 'rita@example.com', password: PASSWORD, remember: false, refreshInBody: true });
    assert.equal(sessionOnly.json().data.refreshToken, undefined, 'una sesión sin «recordarme» nunca lo entrega');

    const renewed = await post('/api/v1/auth/refresh', { refreshToken: backup, refreshInBody: true });
    assert.equal(renewed.statusCode, 200, renewed.body);
    const next = renewed.json().data.refreshToken as string;
    assert.notEqual(next, backup);

    assert.equal((await post('/api/v1/auth/logout', { refreshToken: next })).statusCode, 204);
    assert.equal((await post('/api/v1/auth/refresh', { refreshToken: next })).statusCode, 401);
  });

  test('sin «recordarme» la cookie es de sesión (sin Max-Age)', async () => {
    await signUp('carla@example.com');
    const login = await post('/api/v1/auth/login', { email: 'carla@example.com', password: PASSWORD, remember: false });
    assert.equal(refreshCookie(login)!.maxAge, undefined);
  });

  test('validación: cuerpo incompleto, correo mal formado y términos sin aceptar dan 400', async () => {
    assert.equal((await post('/api/v1/auth/register', { email: 'no-es-correo', password: PASSWORD, acceptTerms: true })).statusCode, 400);
    assert.equal((await post('/api/v1/auth/register', { email: 'x@example.com', password: PASSWORD, acceptTerms: false })).statusCode, 400);
    assert.equal((await post('/api/v1/auth/login', { email: 'x@example.com' })).statusCode, 400);
  });

  test('credenciales erróneas: 401 genérico, sin cookie', async () => {
    await signUp('dani@example.com');
    const res = await post('/api/v1/auth/login', { email: 'dani@example.com', password: WRONG_PASSWORD });
    assert.equal(res.statusCode, 401);
    assert.equal(res.json().error.code, 'INVALID_CREDENTIALS');
    assert.equal(refreshCookie(res), undefined);
  });

  test('registro con un correo ya usado responde igual (202) y no revela nada', async () => {
    await signUp('eva@example.com');
    const again = await post('/api/v1/auth/register', { email: 'eva@example.com', password: PASSWORD, acceptTerms: true });
    assert.equal(again.statusCode, 202);
  });

  test('refresh sin cookie y /me sin token o con token ajeno dan 401', async () => {
    assert.equal((await post('/api/v1/auth/refresh')).statusCode, 401);
    assert.equal((await h.app.inject({ method: 'GET', url: '/api/v1/auth/me' })).statusCode, 401);
    const foreign = h.auth({ userId: 'u-ajeno' }).authorization;
    assert.equal((await h.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { authorization: foreign } })).statusCode, 401, 'un token de otro emisor no vale');
  });

  test('restablecer contraseña por HTTP y cambio de contraseña con sesión', async () => {
    await signUp('fer@example.com');
    assert.equal((await post('/api/v1/auth/forgot-password', { email: 'fer@example.com' })).statusCode, 202);
    assert.equal((await post('/api/v1/auth/forgot-password', { email: 'nadie@example.com' })).statusCode, 202);
    assert.equal((await post('/api/v1/auth/reset-password', { token: mailToken(), password: NEW_PASSWORD })).statusCode, 200);

    const login = await post('/api/v1/auth/login', { email: 'fer@example.com', password: NEW_PASSWORD });
    assert.equal(login.statusCode, 200);
    const headers = { authorization: `Bearer ${login.json().data.accessToken}` };
    const bad = await h.app.inject({ method: 'POST', url: '/api/v1/auth/change-password', headers, payload: { currentPassword: WRONG_PASSWORD, newPassword: PASSWORD } });
    assert.equal(bad.statusCode, 401);
    const ok = await h.app.inject({ method: 'POST', url: '/api/v1/auth/change-password', headers, payload: { currentPassword: NEW_PASSWORD, newPassword: PASSWORD } });
    assert.equal(ok.statusCode, 204);
  });

  test('el JWKS publica solo la clave pública (sin parámetros privados)', async () => {
    const res = await h.app.inject({ method: 'GET', url: '/.well-known/jwks.json' });
    assert.equal(res.statusCode, 200);
    const [key] = res.json().keys;
    assert.equal(key.kty, 'RSA');
    assert.equal(key.alg, 'RS256');
    for (const secret of ['d', 'p', 'q', 'dp', 'dq', 'qi']) assert.equal(key[secret], undefined, `no debe exponer «${secret}»`);
  });

  test('CORS: el cliente web permitido puede enviar credenciales (cookie de refresh); un origen ajeno no recibe permiso', async () => {
    const allowed = await h.app.inject({ method: 'OPTIONS', url: '/api/v1/auth/login', headers: { origin: 'http://localhost:4200', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type,authorization' } });
    assert.equal(allowed.headers['access-control-allow-origin'], 'http://localhost:4200');
    assert.equal(allowed.headers['access-control-allow-credentials'], 'true');
    const foreign = await h.app.inject({ method: 'OPTIONS', url: '/api/v1/auth/login', headers: { origin: 'https://evil.example.com', 'access-control-request-method': 'POST' } });
    assert.equal(foreign.headers['access-control-allow-origin'], undefined);
  });

  test('cabeceras de seguridad en la API y sin caché en las rutas de acceso y de cuentas', async () => {
    const res = await h.app.inject({ method: 'GET', url: '/api/v1/auth/me' });
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['x-frame-options'], 'DENY');
    assert.equal(res.headers['referrer-policy'], 'no-referrer');
    assert.equal(res.headers['cache-control'], 'no-store');
    const accounts = await h.app.inject({ method: 'GET', url: '/api/v1/accounts/00000000-0000-4000-8000-000000000000/members' });
    assert.equal(accounts.headers['cache-control'], 'no-store');
  });
});
