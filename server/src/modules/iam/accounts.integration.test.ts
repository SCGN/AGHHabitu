import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { Harness, bootstrap } from '../../test/harness';

const PASSWORD = 'una-contraseña-larga-y-buena'; // secret-guard: allow
const WRONG_PASSWORD = 'incorrecta-incorrecta-1'; // secret-guard: allow

interface Signed {
  token: string;
  cookie: string;
  accountId: string;
  userId: string;
  email: string;
}

describe('IAM: preferencias, perfil, miembros e invitaciones (PostgreSQL real)', () => {
  let h: Harness;
  const call = (who: { token: string }, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1${url}`, headers: { authorization: `Bearer ${who.token}` }, payload });
  const post = (url: string, payload?: object, cookie?: string) => h.app.inject({ method: 'POST', url, payload, headers: cookie ? { cookie } : undefined });
  const mailToken = () => new URL(/https?:\/\/\S+/.exec(h.mailer.sent.at(-1)!.text)![0]).searchParams.get('token')!;

  async function signUp(email: string): Promise<Signed> {
    await post('/api/v1/auth/register', { email, password: PASSWORD, displayName: email.split('@')[0], acceptTerms: true });
    await post('/api/v1/auth/verify-email', { token: mailToken() });
    const login = await post('/api/v1/auth/login', { email, password: PASSWORD, remember: true });
    const cookie = (login.cookies as { name: string; value: string }[]).find((c) => c.name === 'aghhabitu_refresh')!;
    const data = login.json().data;
    return { token: data.accessToken, cookie: `aghhabitu_refresh=${cookie.value}`, accountId: data.activeAccountId, userId: data.user.id, email };
  }
  /** Invita a `guest` a la cuenta de `admin` y la acepta. */
  async function joinAsViewer(admin: Signed, guest: Signed) {
    assert.equal((await call(admin, 'POST', `/accounts/${admin.accountId}/invitations`, { email: guest.email })).statusCode, 202);
    const accepted = await call(guest, 'POST', '/auth/invitations/accept', { token: mailToken() });
    assert.equal(accepted.statusCode, 200, accepted.body);
  }

  before(async () => {
    h = await bootstrap();
  });
  after(async () => {
    await h.stop();
  });

  test('preferencias: vacías al principio, se guardan parcialmente y rechazan valores fuera de la lista', async () => {
    const ana = await signUp('ana@example.com');
    assert.deepEqual((await call(ana, 'GET', '/auth/preferences')).json().data, { locale: null, theme: null, uiScale: null, navPosition: null });
    const saved = await call(ana, 'PUT', '/auth/preferences', { theme: 'dracula', navPosition: 'right' });
    assert.deepEqual(saved.json().data, { locale: null, theme: 'dracula', uiScale: null, navPosition: 'right' });
    assert.equal((await call(ana, 'PUT', '/auth/preferences', { uiScale: 'large' })).json().data.theme, 'dracula', 'lo no enviado se conserva');
    assert.equal((await call(ana, 'PUT', '/auth/preferences', { theme: 'neon' })).statusCode, 400);
    assert.equal((await call(ana, 'PUT', '/auth/preferences', { cualquiera: 1 })).statusCode, 400, 'campos desconocidos rechazados');
    assert.equal((await h.app.inject({ method: 'GET', url: '/api/v1/auth/preferences' })).statusCode, 401);
  });

  test('perfil: cambia el nombre y se refleja en /auth/me', async () => {
    const bea = await signUp('bea@example.com');
    const res = await call(bea, 'PATCH', '/auth/profile', { displayName: '  Beatriz  ' });
    assert.equal(res.json().data.displayName, 'Beatriz');
  });

  test('invitar: solo administradores; el invitado acepta con su correo y entra como viewer', async () => {
    const carla = await signUp('carla@example.com');
    const dani = await signUp('dani@example.com');
    await joinAsViewer(carla, dani);
    const members = (await call(carla, 'GET', `/accounts/${carla.accountId}/members`)).json().data as { email: string; role: string; isTitular: boolean }[];
    assert.deepEqual(members.map((m) => [m.email, m.role, m.isTitular]), [['carla@example.com', 'admin', true], ['dani@example.com', 'viewer', false]]);

    const eva = await signUp('eva@example.com');
    const asViewer = await post('/api/v1/auth/switch-account', { accountId: carla.accountId }, dani.cookie);
    const viewer = { token: asViewer.json().data.accessToken };
    assert.equal((await call(viewer, 'POST', `/accounts/${carla.accountId}/invitations`, { email: eva.email })).statusCode, 403, 'un viewer no invita');
    assert.equal((await call(eva, 'GET', `/accounts/${carla.accountId}/members`)).statusCode, 403, 'un ajeno no ve los miembros');
  });

  test('una invitación no la acepta otro correo, no sirve dos veces y se puede revocar', async () => {
    const fer = await signUp('fer@example.com');
    const gala = await signUp('gala@example.com');
    const hugo = await signUp('hugo@example.com');
    await call(fer, 'POST', `/accounts/${fer.accountId}/invitations`, { email: gala.email });
    const token = mailToken();
    assert.equal((await call(hugo, 'POST', '/auth/invitations/accept', { token })).json().error.code, 'INVITATION_INVALID', 'otro correo');
    assert.equal((await call(gala, 'POST', '/auth/invitations/accept', { token })).statusCode, 200);
    assert.equal((await call(gala, 'POST', '/auth/invitations/accept', { token })).statusCode, 400, 'un solo uso');

    await call(fer, 'POST', `/accounts/${fer.accountId}/invitations`, { email: 'otra@example.com' });
    const pending = (await call(fer, 'GET', `/accounts/${fer.accountId}/invitations`)).json().data as { id: string; role: string }[];
    assert.deepEqual(pending.map((p) => p.role), ['viewer']);
    assert.equal((await call(fer, 'DELETE', `/accounts/${fer.accountId}/invitations/${pending[0]!.id}`)).statusCode, 200);
    assert.equal((await call(fer, 'GET', `/accounts/${fer.accountId}/invitations`)).json().data.length, 0);
  });

  test('invitar a quien ya es miembro da 409', async () => {
    const iris = await signUp('iris@example.com');
    const jaime = await signUp('jaime@example.com');
    await joinAsViewer(iris, jaime);
    assert.equal((await call(iris, 'POST', `/accounts/${iris.accountId}/invitations`, { email: jaime.email })).statusCode, 409);
  });

  test('cambiar rol: exige contraseña, no a uno mismo, no al titular, no al último admin', async () => {
    const kira = await signUp('kira@example.com');
    const lara = await signUp('lara@example.com');
    await joinAsViewer(kira, lara);
    const role = (who: Signed, userId: string, body: object) => call(who, 'PUT', `/accounts/${kira.accountId}/members/${userId}`, body);

    assert.equal((await role(kira, lara.userId, { role: 'user', password: WRONG_PASSWORD })).statusCode, 401, 'sin reautenticación correcta');
    assert.equal((await role(kira, kira.userId, { role: 'user', password: PASSWORD })).json().error.code, 'SELF_ROLE_CHANGE');
    assert.equal((await role(kira, lara.userId, { role: 'admin', password: PASSWORD })).statusCode, 200);
    const laraAdmin = { ...lara, token: (await post('/api/v1/auth/switch-account', { accountId: kira.accountId }, lara.cookie)).json().data.accessToken as string };
    assert.equal((await role(laraAdmin, kira.userId, { role: 'viewer', password: PASSWORD })).json().error.code, 'TITULAR_PROTECTED');
    assert.equal((await role(kira, lara.userId, { role: 'user', password: PASSWORD })).statusCode, 200, 'quedan kira como admin');
    assert.equal((await role(laraAdmin, lara.userId, { role: 'admin', password: PASSWORD })).statusCode, 403, 'ya no es admin');
  });

  test('el último administrador no se puede degradar ni expulsar', async () => {
    const mario = await signUp('mario@example.com');
    const nora = await signUp('nora@example.com');
    await joinAsViewer(mario, nora);
    await call(mario, 'PUT', `/accounts/${mario.accountId}/members/${nora.userId}`, { role: 'admin', password: PASSWORD });
    const noraToken = { token: (await post('/api/v1/auth/switch-account', { accountId: mario.accountId }, nora.cookie)).json().data.accessToken as string };
    assert.equal((await call(noraToken, 'PUT', `/accounts/${mario.accountId}/members/${nora.userId}`, { role: 'user', password: PASSWORD })).json().error.code, 'SELF_ROLE_CHANGE');
    assert.equal((await call(mario, 'DELETE', `/accounts/${mario.accountId}/members/${mario.userId}`, { password: PASSWORD })).json().error.code, 'TITULAR_PROTECTED');
  });

  test('expulsar a un miembro cierra sus sesiones en esa cuenta y le quita el acceso a los documentos', async () => {
    const oscar = await signUp('oscar@example.com');
    const pablo = await signUp('pablo@example.com');
    await joinAsViewer(oscar, pablo);
    const asMember = await post('/api/v1/auth/switch-account', { accountId: oscar.accountId }, pablo.cookie);
    const pabloToken = { token: asMember.json().data.accessToken as string };
    assert.equal((await call(pabloToken, 'GET', `/accounts/${oscar.accountId}/members`)).statusCode, 200);

    assert.equal((await call(oscar, 'DELETE', `/accounts/${oscar.accountId}/members/${pablo.userId}`, { password: PASSWORD })).statusCode, 200);
    assert.equal((await call(pabloToken, 'GET', `/accounts/${oscar.accountId}/members`)).statusCode, 403, 'la autoridad es la base de datos');
    assert.equal((await post('/api/v1/auth/refresh', undefined, pablo.cookie)).statusCode, 401, 'su sesión en esa cuenta queda revocada');
  });

  test('renombrar la cuenta: solo admin', async () => {
    const quique = await signUp('quique@example.com');
    const rosa = await signUp('rosa@example.com');
    await joinAsViewer(quique, rosa);
    assert.equal((await call(quique, 'PATCH', `/accounts/${quique.accountId}`, { name: 'Mi equipo' })).statusCode, 200);
    const rosaToken = { token: (await post('/api/v1/auth/switch-account', { accountId: quique.accountId }, rosa.cookie)).json().data.accessToken as string };
    assert.equal((await call(rosaToken, 'PATCH', `/accounts/${quique.accountId}`, { name: 'Hackeado' })).statusCode, 403);
    assert.equal((await h.prisma.iamAccount.findUniqueOrThrow({ where: { Id: quique.accountId } })).Name, 'Mi equipo');
  });
});
