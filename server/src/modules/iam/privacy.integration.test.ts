import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { Harness, bootstrap } from '../../test/harness';

const PASSWORD = 'una-contraseña-larga-y-buena'; // secret-guard: allow
const WRONG_PASSWORD = 'incorrecta-incorrecta-1'; // secret-guard: allow
const DAY_MS = 86_400_000;

describe('IAM: privacidad (actividad, exportación, baja en dos fases) con PostgreSQL real', () => {
  let h: Harness;
  let clock = new Date('2026-11-26T10:00:00Z');
  let db: typeof import('../../shared/prisma.js').prisma;
  let iam: import('./iam.service.js').IamService;
  let privacy: import('./privacy.service.js').PrivacyService;
  let accounts: import('./accounts.service.js').AccountsService;
  let mailer: ReturnType<typeof import('./mailer.js').createMemoryMailer>;

  const rejectsWith = (promise: Promise<unknown>, code: string) => assert.rejects(promise, (e: { code?: string }) => e.code === code, `se esperaba ${code}`);
  const lastToken = () => new URL(/https?:\/\/\S+/.exec(mailer.sent.at(-1)!.text)![0]).searchParams.get('token')!;
  const login = async (email: string) => {
    const result = await iam.login({ email, password: PASSWORD, remember: true });
    assert.ok(!('mfaRequired' in result));
    return result;
  };
  async function signUp(email: string) {
    await iam.register({ email, password: PASSWORD, displayName: email.split('@')[0]!, termsVersion: '1' });
    await iam.verifyEmail(lastToken());
    const session = await login(email);
    return { email, userId: session.user.id, accountId: session.activeAccountId! };
  }

  before(async () => {
    h = await bootstrap();
    db = (await import('../../shared/prisma.js')).prisma;
    const { createIamService } = await import('./iam.service.js');
    const { createPrivacyService } = await import('./privacy.service.js');
    const { createAccountsService } = await import('./accounts.service.js');
    const { createMemoryMailer } = await import('./mailer.js');
    const { createAccessTokenSigner } = await import('./tokens.js');
    mailer = createMemoryMailer();
    iam = createIamService({ prisma: db, signer: await createAccessTokenSigner({ issuer: 'aghhabitu-iam', audience: 'aghhabitu' }), mailer, appUrl: 'https://docs.test', now: () => clock });
    privacy = createPrivacyService({ prisma: db, now: () => clock });
    accounts = createAccountsService({ prisma: db, mailer, appUrl: 'https://docs.test', now: () => clock });
  });
  after(async () => {
    await h.stop();
  });

  test('la actividad lista los eventos propios, recientes primero, sin IP ni datos de otros', async () => {
    const ana = await signUp('ana@example.com');
    await signUp('bea@example.com');
    await rejectsWith(iam.login({ email: 'ana@example.com', password: WRONG_PASSWORD, remember: true }, { ip: '203.0.113.7', userAgent: 'Pruebas/1.0' }), 'INVALID_CREDENTIALS');
    const activity = await privacy.activity(ana.userId);
    assert.equal(activity[0]!.type, 'login_failed');
    assert.equal(activity[0]!.device, 'Pruebas/1.0');
    assert.ok(activity.some((e) => e.type === 'register'));
    assert.equal(JSON.stringify(activity).includes('203.0.113.7'), false, 'la IP no sale');
    assert.ok(activity.every((e) => !('ipHash' in e)));
  });

  test('la exportación contiene los datos personales y ningún secreto', async () => {
    const carla = await signUp('carla@example.com');
    const data = await privacy.exportData(carla.userId);
    assert.equal(data.user.email, 'carla@example.com');
    assert.equal(data.accounts.length, 1);
    assert.deepEqual([data.accounts[0]!.role, data.accounts[0]!.isTitular], ['admin', true]);
    assert.ok(data.sessions.length >= 1);
    assert.ok(data.activity.length >= 1);
    const text = JSON.stringify(data);
    for (const secret of ['argon2', 'PasswordHash', 'TokenHash', 'token_hash', 'password_hash']) assert.equal(text.includes(secret), false, `no debe incluir ${secret}`);
  });

  test('darse de baja: exige contraseña, bloquea el acceso, revoca sesiones y manda la cuenta a la papelera', async () => {
    const dani = await signUp('dani@example.com');
    const session = await login('dani@example.com');
    await rejectsWith(privacy.requestDeletion(dani.userId, WRONG_PASSWORD), 'REAUTH_FAILED');
    const { purgeAfter } = await privacy.requestDeletion(dani.userId, PASSWORD);
    assert.equal(purgeAfter.getTime(), clock.getTime() + 14 * DAY_MS);
    await rejectsWith(iam.refresh(session.refreshToken), 'SESSION_INVALID');
    const account = await db.iamAccount.findUniqueOrThrow({ where: { Id: dani.accountId } });
    assert.deepEqual([account.Status, account.TrashReason], ['trashed', 'user_deleted']);
    assert.equal((await db.iamUser.findUniqueOrThrow({ where: { Id: dani.userId } })).Status, 'active');
  });

  test('iniciar sesión dentro del plazo deshace la baja y restaura la cuenta', async () => {
    const eva = await signUp('eva@example.com');
    await privacy.requestDeletion(eva.userId, PASSWORD);
    clock = new Date(clock.getTime() + 13 * DAY_MS);
    const session = await login('eva@example.com');
    assert.equal(session.user.id, eva.userId);
    assert.equal((await db.iamUser.findUniqueOrThrow({ where: { Id: eva.userId } })).DeletedAt, null);
    assert.equal((await db.iamAccount.findUniqueOrThrow({ where: { Id: eva.accountId } })).Status, 'active');
    assert.equal(await privacy.purgeExpired(), 0, 'nada que borrar tras recuperarla');
    clock = new Date('2026-11-26T10:00:00Z');
  });

  test('pasado el plazo no se puede entrar y el borrado definitivo elimina identidad, eventos y cuenta, y anonimiza la proyección', async () => {
    const fer = await signUp('fer@example.com');
    await db.appUser.create({ data: { Id: fer.userId, Email: fer.email, FullName: 'Fer' } });
    const purge = (await import('./privacy.service.js')).createPrivacyService({
      prisma: db,
      now: () => clock,
      anonymizeProjection: async (userId) => {
        await db.appUser.updateMany({ where: { Id: userId }, data: { Email: `eliminado-${userId}@invalid`, FullName: 'Usuario eliminado' } });
      },
    });
    await purge.requestDeletion(fer.userId, PASSWORD);

    clock = new Date(clock.getTime() + 13 * DAY_MS);
    assert.equal(await purge.purgeExpired(), 0, 'dentro del plazo no se borra');
    clock = new Date(clock.getTime() + 2 * DAY_MS);
    await rejectsWith(iam.login({ email: fer.email, password: PASSWORD, remember: true }), 'INVALID_CREDENTIALS');
    assert.ok((await purge.purgeExpired()) >= 1, 'se borran las bajas vencidas (también la de dani, de otro test)');

    assert.equal(await db.iamUser.count({ where: { Id: fer.userId } }), 0);
    assert.equal(await db.iamAccount.count({ where: { Id: fer.accountId } }), 0);
    assert.equal(await db.iamEvent.count({ where: { UserId: fer.userId } }), 0);
    const projected = await db.appUser.findFirstOrThrow({ where: { Id: fer.userId } });
    assert.deepEqual([projected.FullName, projected.Email.startsWith('eliminado-')], ['Usuario eliminado', true]);
    assert.equal(await purge.purgeExpired(), 0, 'idempotente');
    clock = new Date('2026-11-26T10:00:00Z');
  });

  test('no se puede dar de baja con otras personas en la cuenta, ni siendo miembro de una ajena; salir lo desbloquea', async () => {
    const gala = await signUp('gala@example.com');
    const hugo = await signUp('hugo@example.com');
    await accounts.invite(gala.accountId, gala.userId, hugo.email);
    await accounts.acceptInvitation(hugo.userId, lastToken());

    await rejectsWith(privacy.requestDeletion(gala.userId, PASSWORD), 'ACCOUNT_HAS_MEMBERS');
    await rejectsWith(privacy.requestDeletion(hugo.userId, PASSWORD), 'LEAVE_OTHER_ACCOUNTS');
    await rejectsWith(accounts.leaveAccount(gala.accountId, gala.userId), 'TITULAR_PROTECTED');
    await accounts.leaveAccount(gala.accountId, hugo.userId);
    assert.ok((await privacy.requestDeletion(gala.userId, PASSWORD)).purgeAfter);
  });

  test('el Owner raíz no puede darse de baja', async () => {
    const jefa = await signUp('jefa@example.com');
    await db.iamUser.update({ where: { Id: jefa.userId }, data: { IsOwner: true } });
    await rejectsWith(privacy.requestDeletion(jefa.userId, PASSWORD), 'OWNER_PROTECTED');
  });

  test('HTTP: actividad, exportación como descarga y baja con la cookie borrada', async () => {
    const post = (url: string, payload?: object, headers?: Record<string, string>) => h.app.inject({ method: 'POST', url, payload, headers });
    const mail = () => new URL(/https?:\/\/\S+/.exec(h.mailer.sent.at(-1)!.text)![0]).searchParams.get('token')!;
    await post('/api/v1/auth/register', { email: 'iris@example.com', password: PASSWORD, displayName: 'Iris', acceptTerms: true });
    await post('/api/v1/auth/verify-email', { token: mail() });
    const session = await post('/api/v1/auth/login', { email: 'iris@example.com', password: PASSWORD });
    const auth = { authorization: `Bearer ${session.json().data.accessToken}` };

    const activity = await h.app.inject({ method: 'GET', url: '/api/v1/auth/activity', headers: auth });
    assert.equal(activity.statusCode, 200);
    assert.ok(activity.json().data.length >= 2);

    const exported = await h.app.inject({ method: 'GET', url: '/api/v1/auth/export', headers: auth });
    assert.equal(exported.statusCode, 200);
    assert.match(String(exported.headers['content-disposition']), /attachment; filename="aghhabitu-mis-datos\.json"/);
    assert.equal(JSON.parse(exported.body).user.email, 'iris@example.com');
    assert.equal((await h.app.inject({ method: 'GET', url: '/api/v1/auth/export' })).statusCode, 401);

    assert.equal((await post('/api/v1/auth/delete-account', { password: WRONG_PASSWORD }, auth)).statusCode, 401);
    const deleted = await post('/api/v1/auth/delete-account', { password: PASSWORD }, auth);
    assert.equal(deleted.statusCode, 200, deleted.body);
    assert.ok(deleted.json().data.purgeAfter);
  });
});
