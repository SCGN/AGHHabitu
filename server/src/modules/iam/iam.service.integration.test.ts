import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { jwtVerify } from 'jose';
import { Harness, bootstrap } from '../../test/harness';

const PASSWORD = 'una-contraseña-larga-y-buena'; // secret-guard: allow
const OTHER_PASSWORD = 'otra-contraseña-larga-valida'; // secret-guard: allow
const NEW_PASSWORD = 'nueva-contraseña-muy-larga-1'; // secret-guard: allow
const NEWER_PASSWORD = 'nueva-contraseña-muy-larga-2'; // secret-guard: allow
const REPETITIVE_PASSWORD = 'a'.repeat(16);

describe('IAM: registro, sesiones y contraseñas (PostgreSQL real)', () => {
  let h: Harness;
  let clock = new Date('2026-11-26T10:00:00Z');
  let service: import('./iam.service.js').IamService;
  let signer: import('./tokens.js').AccessTokenSigner;
  let mailer: ReturnType<typeof import('./mailer.js').createMemoryMailer>;
  let db: typeof import('../../shared/prisma.js').prisma;

  const register = (email: string, extra: Partial<import('./iam.service.js').RegisterInput> = {}) =>
    service.register({ email, password: PASSWORD, displayName: 'Ana', termsVersion: '2026-11', ...extra });
  const lastToken = () => new URL(/https?:\/\/\S+/.exec(mailer.sent.at(-1)!.text)![0]).searchParams.get('token')!;
  const verified = async (email: string) => {
    await register(email);
    await service.verifyEmail(lastToken());
  };
  const loginAs = async (email: string, password = PASSWORD, remember = true) => {
    const result = await service.login({ email, password, remember });
    assert.ok(!('mfaRequired' in result), 'el login no debía pedir segundo factor');
    return result;
  };
  const rejectsWith = (promise: Promise<unknown>, code: string) =>
    assert.rejects(promise, (error: { code?: string }) => error.code === code, `se esperaba ${code}`);

  before(async () => {
    h = await bootstrap();
    db = (await import('../../shared/prisma.js')).prisma;
    const { createIamService } = await import('./iam.service.js');
    const { createMemoryMailer } = await import('./mailer.js');
    const { createAccessTokenSigner } = await import('./tokens.js');
    mailer = createMemoryMailer();
    signer = await createAccessTokenSigner({ issuer: 'aghhabitu-iam', audience: 'aghhabitu' });
    service = createIamService({ prisma: db, signer, mailer, appUrl: 'https://docs.test', ownerEmail: 'jefa@example.com', now: () => clock });
  });
  after(async () => {
    await h.stop();
  });

  test('registrar crea usuario pendiente, cuenta propia (admin y titular) y preferencias; el correo lleva un enlace', async () => {
    await register('Ana@Example.com');
    const user = await db.iamUser.findUniqueOrThrow({ where: { EmailNormalized: 'ana@example.com' }, include: { Memberships: true, Preferences: true } });
    assert.equal(user.Email, 'Ana@Example.com');
    assert.equal(user.Status, 'pending');
    assert.equal(user.IsOwner, false);
    assert.match(user.PasswordHash ?? '', /^\$argon2id\$/);
    assert.equal(user.Memberships.length, 1);
    assert.deepEqual([user.Memberships[0]!.Role, user.Memberships[0]!.IsPrimary], ['admin', true]);
    assert.ok(user.Preferences);
    assert.match(mailer.sent.at(-1)!.text, /^Confirma tu cuenta: https:\/\/docs\.test\/verify-email\?token=/);
  });

  test('el token del correo solo se guarda como hash y sirve una vez', async () => {
    await register('bea@example.com');
    const token = lastToken();
    assert.equal(await db.iamToken.count({ where: { TokenHash: token } }), 0, 'el token en claro no está en la base');
    await service.verifyEmail(token);
    await rejectsWith(service.verifyEmail(token), 'TOKEN_INVALID');
    const user = await db.iamUser.findUniqueOrThrow({ where: { EmailNormalized: 'bea@example.com' } });
    assert.equal(user.Status, 'active');
    assert.ok(user.EmailVerifiedAt);
  });

  test('sin confirmar el correo no se puede entrar', async () => {
    await register('carlos@example.com');
    await rejectsWith(loginAs('carlos@example.com'), 'EMAIL_NOT_VERIFIED');
  });

  test('registrar un correo existente no crea otro usuario ni lo delata', async () => {
    await register('dora@example.com');
    await service.verifyEmail(lastToken());
    const before = await db.iamUser.count();
    await register('DORA@example.com');
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(await db.iamUser.count(), before);
    assert.equal(mailer.sent.at(-1)!.subject, 'Ya tienes una cuenta');
  });

  test('rechaza contraseñas débiles', async () => {
    await rejectsWith(register('eva@example.com', { password: 'corta' }), 'WEAK_PASSWORD');
    await rejectsWith(register('eva@example.com', { password: 'eva@example.com' }), 'WEAK_PASSWORD');
    await rejectsWith(register('eva@example.com', { password: REPETITIVE_PASSWORD }), 'WEAK_PASSWORD');
    assert.equal(await db.iamUser.count({ where: { EmailNormalized: 'eva@example.com' } }), 0);
  });

  test('quien se registra con el correo del Owner raíz recibe el rol', async () => {
    await register('jefa@example.com');
    assert.equal((await db.iamUser.findUniqueOrThrow({ where: { EmailNormalized: 'jefa@example.com' } })).IsOwner, true);
  });

  test('login correcto: token de acceso RS256 verificable con las claves públicas y refresh opaco', async () => {
    await verified('fran@example.com');
    const session = await loginAs('fran@example.com');
    const { payload } = await jwtVerify(session.accessToken, signer.keys, { issuer: 'aghhabitu-iam', audience: 'aghhabitu', algorithms: ['RS256'] });
    assert.equal(payload.sub, session.user.id);
    assert.equal(payload['org'], session.activeAccountId);
    assert.equal(payload['role'], 'admin');
    assert.equal(session.user.accounts.length, 1);
    assert.ok(session.refreshToken.length >= 40);
    assert.equal(session.refreshMaxAgeMs, 180 * 24 * 3_600_000);
    assert.equal(await db.iamSession.count({ where: { TokenHash: session.refreshToken } }), 0, 'el refresh en claro no está en la base');
  });

  test('sin «recordarme» la sesión caduca por inactividad a las 12 h y la cookie es de sesión', async () => {
    await verified('gala@example.com');
    const session = await loginAs('gala@example.com', PASSWORD, false);
    assert.equal(session.refreshMaxAgeMs, null);
    clock = new Date(clock.getTime() + 13 * 3_600_000);
    await rejectsWith(service.refresh(session.refreshToken), 'SESSION_EXPIRED');
    clock = new Date('2026-11-26T10:00:00Z');
  });

  test('contraseña errónea y correo inexistente dan el mismo error y quedan auditados', async () => {
    await verified('hugo@example.com');
    await rejectsWith(loginAs('hugo@example.com', OTHER_PASSWORD), 'INVALID_CREDENTIALS');
    await rejectsWith(loginAs('nadie@example.com'), 'INVALID_CREDENTIALS');
    assert.ok((await db.iamEvent.count({ where: { EventType: 'login_failed' } })) >= 2);
  });

  test('refresh rota el token; reutilizar uno ya rotado fuera de la ventana de gracia revoca toda la familia', async () => {
    await verified('iris@example.com');
    const first = await loginAs('iris@example.com');
    const second = await service.refresh(first.refreshToken);
    assert.notEqual(second.refreshToken, first.refreshToken);
    const before = clock;
    clock = new Date(clock.getTime() + 21_000);
    try {
      await rejectsWith(service.refresh(first.refreshToken), 'SESSION_INVALID');
      await rejectsWith(service.refresh(second.refreshToken), 'SESSION_INVALID');
      assert.ok((await db.iamEvent.count({ where: { EventType: 'refresh_reuse' } })) >= 1);
    } finally {
      clock = before;
    }
  });

  test('un refresh rotado hace unos segundos (respuesta perdida) se admite otra vez sin revocar la familia', async () => {
    await verified('ines@example.com');
    const first = await loginAs('ines@example.com');
    const second = await service.refresh(first.refreshToken);
    const retried = await service.refresh(first.refreshToken);
    assert.notEqual(retried.refreshToken, first.refreshToken);
    await service.refresh(second.refreshToken);
    await service.refresh(retried.refreshToken);
  });

  test('dos refresh simultáneos con el mismo token: ambos obtienen sesión y la familia sigue viva', async () => {
    await verified('jaime@example.com');
    const session = await loginAs('jaime@example.com');
    const results = await Promise.allSettled([service.refresh(session.refreshToken), service.refresh(session.refreshToken)]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 2);
    const winner = results.find((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof service.refresh>>> => r.status === 'fulfilled')!;
    await service.refresh(winner.value.refreshToken);
  });

  test('logout revoca la sesión', async () => {
    await verified('kira@example.com');
    const session = await loginAs('kira@example.com');
    await service.logout(session.refreshToken);
    await rejectsWith(service.refresh(session.refreshToken), 'SESSION_INVALID');
    await service.logout(undefined);
  });

  test('restablecer contraseña: enlace de un solo uso, cierra todas las sesiones y la antigua deja de valer', async () => {
    await verified('lara@example.com');
    const session = await loginAs('lara@example.com');
    await service.forgotPassword('lara@example.com');
    const token = lastToken();
    await service.resetPassword(token, NEW_PASSWORD);
    await rejectsWith(service.resetPassword(token, NEWER_PASSWORD), 'TOKEN_INVALID');
    await rejectsWith(service.refresh(session.refreshToken), 'SESSION_INVALID');
    await rejectsWith(loginAs('lara@example.com'), 'INVALID_CREDENTIALS');
    assert.ok((await loginAs('lara@example.com', NEW_PASSWORD)).accessToken);
  });

  test('«olvidé mi contraseña» no delata si el correo existe', async () => {
    const sent = mailer.sent.length;
    await service.forgotPassword('no-existe@example.com');
    assert.equal(mailer.sent.length, sent);
  });

  test('el enlace de restablecer caduca a la hora', async () => {
    await verified('mario@example.com');
    await service.forgotPassword('mario@example.com');
    const token = lastToken();
    clock = new Date(clock.getTime() + 61 * 60_000);
    await rejectsWith(service.resetPassword(token, NEW_PASSWORD), 'TOKEN_INVALID');
    clock = new Date('2026-11-26T10:00:00Z');
  });

  test('cambiar la contraseña exige la actual, aplica la política y cierra las sesiones', async () => {
    await verified('nora@example.com');
    const session = await loginAs('nora@example.com');
    await rejectsWith(service.changePassword(session.user.id, OTHER_PASSWORD, NEW_PASSWORD), 'INVALID_CREDENTIALS');
    await rejectsWith(service.changePassword(session.user.id, PASSWORD, 'corta'), 'WEAK_PASSWORD');
    await rejectsWith(service.changePassword(session.user.id, PASSWORD, PASSWORD), 'SAME_PASSWORD');
    await service.changePassword(session.user.id, PASSWORD, NEW_PASSWORD);
    await rejectsWith(service.refresh(session.refreshToken), 'SESSION_INVALID');
  });

  test('un usuario suspendido no puede entrar ni renovar', async () => {
    await verified('oscar@example.com');
    const session = await loginAs('oscar@example.com');
    await db.iamUser.update({ where: { Id: session.user.id }, data: { Status: 'suspended' } });
    await rejectsWith(loginAs('oscar@example.com'), 'USER_SUSPENDED');
    await rejectsWith(service.refresh(session.refreshToken), 'SESSION_INVALID');
  });

  test('una contraseña filtrada se rechaza al registrar, restablecer y cambiar (con la comprobación activa)', async () => {
    const { createIamService } = await import('./iam.service.js');
    const strict = createIamService({ prisma: db, signer, mailer, appUrl: 'https://docs.test', now: () => clock, isPwned: async (password) => password.startsWith('filtrada') });
    const LEAKED = 'filtrada-pero-larga-1'; // secret-guard: allow
    await rejectsWith(strict.register({ email: 'leak@example.com', password: LEAKED, displayName: 'L', termsVersion: '1' }), 'WEAK_PASSWORD');
    assert.equal(await db.iamUser.count({ where: { EmailNormalized: 'leak@example.com' } }), 0);

    await strict.register({ email: 'leak@example.com', password: PASSWORD, displayName: 'L', termsVersion: '1' });
    await strict.verifyEmail(lastToken());
    const session = await strict.login({ email: 'leak@example.com', password: PASSWORD, remember: true });
    assert.ok(!('mfaRequired' in session));
    await rejectsWith(strict.changePassword(session.user.id, PASSWORD, LEAKED), 'WEAK_PASSWORD');
    await strict.forgotPassword('leak@example.com');
    await rejectsWith(strict.resetPassword(lastToken(), LEAKED), 'WEAK_PASSWORD');
    assert.ok((await strict.login({ email: 'leak@example.com', password: PASSWORD, remember: true })), 'la contraseña anterior sigue valiendo');
  });
});
