import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import type { HandoffRedeemResponse } from '../../platform/contracts/auth';
import { Harness, bootstrap } from '../../test/harness';

describe('traspaso de sesión desde GradualHQ (PostgreSQL real)', () => {
  let h: Harness;
  before(async () => {
    h = await bootstrap();
  });
  after(async () => {
    await h.stop();
  });

  const claims = (extra: Partial<HandoffRedeemResponse> = {}): HandoffRedeemResponse => ({
    sub: randomUUID(),
    email: `${randomUUID().slice(0, 8)}@example.com`,
    name: 'Ana Host',
    locale: 'es',
    org: { id: randomUUID(), slug: 'acme', name: 'Acme' },
    role: 'member',
    caps: [],
    params: { mode: 'full' },
    ...extra,
  });
  const offer = (c: HandoffRedeemResponse) => {
    const code = `codigo-${randomUUID()}`;
    h.host.state.handoffs.set(code, c);
    return code;
  };
  const enter = (code: string) => h.app.inject({ method: 'POST', url: '/api/v1/auth/host-handoff', payload: { code } });

  test('un usuario nuevo entra sin contraseña: usuario y cuenta nacen con los ids del host y la sesión queda en esa organización', async () => {
    const c = claims();
    const res = await enter(offer(c));
    assert.equal(res.statusCode, 200, res.body);
    const data = res.json().data;
    assert.ok(data.accessToken);
    assert.equal(data.activeAccountId, c.org.id);
    assert.equal(data.user.id, c.sub);
    assert.equal(data.orgId, c.org.id);
    assert.deepEqual(data.params, { mode: 'full' });
    assert.match(res.headers['set-cookie'] as string, /HttpOnly/i);

    const user = await h.prisma.iamUser.findUniqueOrThrow({ where: { Id: c.sub } });
    assert.equal(user.PasswordHash, null);
    assert.ok(user.EmailVerifiedAt);
    const identity = await h.prisma.iamUserIdentity.findFirstOrThrow({ where: { UserId: c.sub, Provider: 'gradualhq' } });
    assert.equal(identity.ProviderSubject, c.sub);
    const member = await h.prisma.iamAccountMember.findFirstOrThrow({ where: { UserId: c.sub, AccountId: c.org.id } });
    assert.equal(member.Role, 'user');
    assert.equal(member.IsPrimary, true);

    const me = await h.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { authorization: `Bearer ${data.accessToken}` } });
    assert.equal(me.statusCode, 200);
  });

  test('la foto del host se guarda al entrar, llega en /auth/me, se conserva si el host no la envía y se borra si la quita', async () => {
    const c = claims({ avatarUrl: 'https://lh3.googleusercontent.com/a/foto=s256-c' });
    const first = await enter(offer(c));
    assert.equal(first.statusCode, 200, first.body);
    assert.equal(first.json().data.user.avatarUrl, 'https://lh3.googleusercontent.com/a/foto=s256-c');
    const me = await h.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { authorization: `Bearer ${first.json().data.accessToken}` } });
    assert.equal(me.json().data.avatarUrl, 'https://lh3.googleusercontent.com/a/foto=s256-c');

    const { avatarUrl: _omitted, ...withoutField } = c;
    await enter(offer(withoutField));
    assert.equal((await h.prisma.iamUser.findUniqueOrThrow({ where: { Id: c.sub } })).AvatarUrl, 'https://lh3.googleusercontent.com/a/foto=s256-c');

    await enter(offer({ ...c, avatarUrl: null }));
    assert.equal((await h.prisma.iamUser.findUniqueOrThrow({ where: { Id: c.sub } })).AvatarUrl, null);
  });

  test('el código se canjea una sola vez', async () => {
    const code = offer(claims());
    assert.equal((await enter(code)).statusCode, 200);
    const again = await enter(code);
    assert.equal(again.statusCode, 401);
    assert.equal(again.json().error.code, 'HANDOFF_INVALID');
  });

  test('el rol de la organización del host se traduce: admin/owner → admin, viewer → viewer', async () => {
    const admin = claims({ role: 'admin' });
    await enter(offer(admin));
    assert.equal((await h.prisma.iamAccountMember.findFirstOrThrow({ where: { UserId: admin.sub } })).Role, 'admin');
    const viewer = claims({ role: 'viewer' });
    await enter(offer(viewer));
    assert.equal((await h.prisma.iamAccountMember.findFirstOrThrow({ where: { UserId: viewer.sub } })).Role, 'viewer');
  });

  test('en la segunda entrada no se duplica nada y el rol se actualiza al del host', async () => {
    const c = claims();
    await enter(offer(c));
    await enter(offer({ ...c, role: 'admin' }));
    assert.equal(await h.prisma.iamUser.count({ where: { Id: c.sub } }), 1);
    assert.equal(await h.prisma.iamUserIdentity.count({ where: { UserId: c.sub, Provider: 'gradualhq' } }), 1);
    assert.equal(await h.prisma.iamAccount.count({ where: { Id: c.org.id } }), 1);
    assert.equal((await h.prisma.iamAccountMember.findFirstOrThrow({ where: { UserId: c.sub, AccountId: c.org.id } })).Role, 'admin');
  });

  test('una persona con dos organizaciones del host tiene dos cuentas locales y la activa es la de cada entrada', async () => {
    const first = claims();
    await enter(offer(first));
    const second = { ...first, org: { id: randomUUID(), slug: 'beta', name: 'Beta' } };
    const res = await enter(offer(second));
    assert.equal(res.json().data.activeAccountId, second.org.id);
    assert.equal(await h.prisma.iamAccountMember.count({ where: { UserId: first.sub } }), 2);
  });

  test('un usuario local verificado con el mismo correo pero otro id se vincula sin cambiar su id', async () => {
    const c = claims();
    const local = await h.prisma.iamUser.create({ data: { Email: c.email, EmailNormalized: c.email, DisplayName: 'Local', Status: 'active', EmailVerifiedAt: new Date() } });
    assert.equal((await enter(offer(c))).statusCode, 200);
    const identity = await h.prisma.iamUserIdentity.findUniqueOrThrow({ where: { Provider_ProviderSubject: { Provider: 'gradualhq', ProviderSubject: c.sub } } });
    assert.equal(identity.UserId, local.Id);
    assert.equal(await h.prisma.iamUser.count({ where: { EmailNormalized: c.email } }), 1);
  });

  test('un usuario local con el mismo correo SIN verificar se adopta: el host ya verificó el correo y la contraseña que fijó un tercero se anula', async () => {
    const c = claims();
    const local = await h.prisma.iamUser.create({ data: { Email: c.email, EmailNormalized: c.email, DisplayName: 'Local', PasswordHash: 'hash-de-un-tercero', Status: 'pending' } });
    const res = await enter(offer(c));
    assert.equal(res.statusCode, 200, res.body);
    const adopted = await h.prisma.iamUser.findUniqueOrThrow({ where: { Id: local.Id } });
    assert.equal(adopted.PasswordHash, null);
    assert.equal(adopted.Status, 'active');
    assert.ok(adopted.EmailVerifiedAt);
    const identity = await h.prisma.iamUserIdentity.findUniqueOrThrow({ where: { Provider_ProviderSubject: { Provider: 'gradualhq', ProviderSubject: c.sub } } });
    assert.equal(identity.UserId, local.Id);
    assert.equal(await h.prisma.iamUser.count({ where: { EmailNormalized: c.email } }), 1);
    const login = await h.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: c.email, password: 'hash-de-un-tercero', remember: false } });
    assert.equal(login.statusCode, 401, 'la contraseña anterior ya no sirve');
  });

  test('si el host declara el correo sin verificar no se crea ni se vincula nada', async () => {
    const c = claims({ emailVerified: false });
    const res = await enter(offer(c));
    assert.equal(res.statusCode, 403);
    assert.equal(res.json().error.code, 'HANDOFF_EMAIL_UNVERIFIED');
    assert.equal(await h.prisma.iamUser.count({ where: { EmailNormalized: c.email } }), 0);
    assert.equal(await h.prisma.iamUserIdentity.count({ where: { Provider: 'gradualhq', ProviderSubject: c.sub } }), 0);
  });

  test('un usuario local con el mismo correo y el mismo id se vincula', async () => {
    const c = claims();
    await h.prisma.iamUser.create({ data: { Id: c.sub, Email: c.email, EmailNormalized: c.email, DisplayName: 'Local', Status: 'active', EmailVerifiedAt: new Date() } });
    assert.equal((await enter(offer(c))).statusCode, 200);
    assert.equal(await h.prisma.iamUserIdentity.count({ where: { Provider: 'gradualhq', ProviderSubject: c.sub } }), 1);
  });

  test('un usuario suspendido en la app no entra aunque el host lo admita', async () => {
    const c = claims();
    await enter(offer(c));
    await h.prisma.iamUser.update({ where: { Id: c.sub }, data: { Status: 'suspended' } });
    assert.equal((await enter(offer(c))).statusCode, 403);
  });

  test('identificadores que no son UUID se rechazan', async () => {
    const res = await enter(offer(claims({ org: { id: 'no-es-uuid', slug: 'x', name: 'X' } })));
    assert.equal(res.statusCode, 400);
  });

  test('con el host caído responde 503 y sin código 400', async () => {
    h.host.state.down = true;
    const down = await enter(`codigo-${randomUUID()}`);
    h.host.state.down = false;
    assert.equal(down.statusCode, 503);
    assert.equal(down.json().error.code, 'HOST_UNAVAILABLE');
    assert.equal((await h.app.inject({ method: 'POST', url: '/api/v1/auth/host-handoff', payload: {} })).statusCode, 400);
  });
});
