import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { Harness, bootstrap } from '../../test/harness';

const PASSWORD = 'una-contraseña-larga-y-buena'; // secret-guard: allow

interface Signed {
  token: string;
  cookie: string;
  accountId: string;
  userId: string;
}

describe('Identidad propia → Habitu: un usuario de iam_* usa la API de crecimiento sin host (PostgreSQL real)', () => {
  let h: Harness;
  const post = (url: string, payload?: object, cookie?: string) => h.app.inject({ method: 'POST', url, payload, headers: cookie ? { cookie } : undefined });
  const mailToken = () => new URL(/https?:\/\/\S+/.exec(h.mailer.sent.at(-1)!.text)![0]).searchParams.get('token')!;
  const org = (who: Signed, path: string, method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'GET', payload?: object, token = who.token) =>
    h.app.inject({ method, url: `/api/v1/organizations/${who.accountId}${path}`, headers: { authorization: `Bearer ${token}` }, payload });

  async function signUp(email: string): Promise<Signed> {
    await post('/api/v1/auth/register', { email, password: PASSWORD, displayName: email.split('@')[0], acceptTerms: true });
    await post('/api/v1/auth/verify-email', { token: mailToken() });
    const login = await post('/api/v1/auth/login', { email, password: PASSWORD, remember: true });
    assert.equal(login.statusCode, 200, login.body);
    const cookie = (login.cookies as { name: string; value: string }[]).find((c) => c.name === 'aghhabitu_refresh')!;
    const data = login.json().data;
    return { token: data.accessToken, cookie: `aghhabitu_refresh=${cookie.value}`, accountId: data.activeAccountId, userId: data.user.id };
  }

  const asMember = async (who: Signed, accountId: string): Promise<Signed> => {
    const switched = await post('/api/v1/auth/switch-account', { accountId }, who.cookie);
    assert.equal(switched.statusCode, 200, switched.body);
    return { ...who, accountId, token: switched.json().data.accessToken as string };
  };

  before(async () => {
    h = await bootstrap({ hostless: true });
  });
  after(async () => {
    await h.stop();
  });

  test('el titular crea un área de vida, la lista y la lee de vuelta', async () => {
    const ana = await signUp('ana@example.com');
    const created = await org(ana, '/areas', 'POST', { name: 'Salud' });
    assert.equal(created.statusCode, 201, created.body);
    const area = created.json().data as { Id: string; Name: string };
    const list = (await org(ana, '/areas')).json().data as { Id: string }[];
    assert.deepEqual(list.map((a) => a.Id), [area.Id]);
    assert.equal((await org(ana, `/areas/${area.Id}`)).json().data.Name, 'Salud');
  });

  test('aislamiento: otra cuenta no ve ni toca las áreas ajenas', async () => {
    const bea = await signUp('bea@example.com');
    const carla = await signUp('carla@example.com');
    const area = (await org(bea, '/areas', 'POST', { name: 'Mía' })).json().data as { Id: string };
    assert.deepEqual((await org(carla, '/areas')).json().data, []);
    assert.equal((await org(bea, '/areas', 'GET', undefined, carla.token)).statusCode, 403, 'la organización de la URL no es la del token');
    assert.equal((await org(carla, `/areas/${area.Id}`)).statusCode, 404);
    assert.equal((await h.app.inject({ method: 'GET', url: `/api/v1/organizations/${bea.accountId}/areas` })).statusCode, 401);
  });

  test('el rol de la cuenta manda: viewer solo lee; user crea lo suyo pero no modifica lo ajeno; admin todo', async () => {
    const dani = await signUp('dani@example.com');
    const eva = await signUp('eva@example.com');
    const fer = await signUp('fer@example.com');
    const area = (await org(dani, '/areas', 'POST', { name: 'De Dani' })).json().data as { Id: string };
    await h.prisma.iamAccountMember.createMany({ data: [
      { AccountId: dani.accountId, UserId: eva.userId, Role: 'user' },
      { AccountId: dani.accountId, UserId: fer.userId, Role: 'viewer' },
    ] });
    const user = await asMember(eva, dani.accountId);
    const viewer = await asMember(fer, dani.accountId);

    assert.equal((await org(viewer, '/areas')).json().data.length, 1, 'el viewer ve las áreas de la cuenta');
    assert.equal((await org(viewer, '/areas', 'POST', { name: 'X' })).statusCode, 403, 'el viewer no crea');
    assert.equal((await org(user, '/areas', 'POST', { name: 'Del user' })).statusCode, 201, 'el user crea');
    assert.equal((await org(user, `/areas/${area.Id}`, 'PUT', { name: 'Robada' })).statusCode, 403, 'el user no modifica el área de otro');
    assert.equal((await org(dani, `/areas/${area.Id}`, 'PUT', { name: 'Renombrada' })).statusCode, 200, 'el admin sí');
  });

  test('autoridad en BD: expulsar a un miembro o suspenderlo surte efecto sin esperar a que caduque su token', async () => {
    const gala = await signUp('gala@example.com');
    const hugo = await signUp('hugo@example.com');
    await org(gala, '/areas', 'POST', { name: 'Gala' });
    await h.prisma.iamAccountMember.create({ data: { AccountId: gala.accountId, UserId: hugo.userId, Role: 'user' } });
    const member = await asMember(hugo, gala.accountId);
    assert.equal((await org(member, '/areas')).statusCode, 200);
    await h.prisma.iamAccountMember.update({ where: { AccountId_UserId: { AccountId: gala.accountId, UserId: hugo.userId } }, data: { RemovedAt: new Date() } });
    assert.equal((await org(member, '/areas')).statusCode, 401);
    await h.prisma.iamUser.update({ where: { Id: gala.userId }, data: { Status: 'suspended' } });
    assert.equal((await org(gala, '/areas')).statusCode, 401);
  });

  test('un token firmado con otra clave que se hace pasar por nuestro emisor no abre la API', async () => {
    const ines = await signUp('ines@example.com');
    const [header, payload] = ines.token.split('.');
    const forged = `${header}.${payload}.${'A'.repeat(342)}`;
    assert.equal((await org(ines, '/areas', 'GET', undefined, forged)).statusCode, 401);
  });

  test('Google: alta con su cuenta propia y acceso a la API; correo sin confirmar en Google se rechaza', async () => {
    assert.equal((await h.app.inject({ method: 'GET', url: '/api/v1/auth/google/config' })).json().data.enabled, true);
    h.googleProfiles.set('codigo-lola-0001', { subject: 'g-lola', email: 'lola@gmail.com', emailVerified: true, name: 'Lola' });
    const res = await post('/api/v1/auth/google', { code: 'codigo-lola-0001' });
    assert.equal(res.statusCode, 200, res.body);
    const data = res.json().data;
    const lola: Signed = { token: data.accessToken, cookie: '', accountId: data.activeAccountId, userId: data.user.id };
    assert.equal((await org(lola, '/areas', 'POST', { name: 'De Lola' })).statusCode, 201);
    h.googleProfiles.set('codigo-sin-verificar', { subject: 'g-x', email: 'x@gmail.com', emailVerified: false });
    assert.equal((await post('/api/v1/auth/google', { code: 'codigo-sin-verificar' })).json().error.code, 'GOOGLE_EMAIL_NOT_VERIFIED');
  });
});
