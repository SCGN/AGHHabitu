import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { Harness, bootstrap } from '../../test/harness';
import { base32Decode, totpCode } from './totp';

const PASSWORD = 'una-contraseña-larga-y-buena'; // secret-guard: allow
const WRONG_PASSWORD = 'incorrecta-incorrecta-1'; // secret-guard: allow
const STEP_MS = 30_000;

describe('IAM: verificación en dos pasos (PostgreSQL real)', () => {
  let h: Harness;
  let clock = new Date('2026-11-26T10:00:00Z');
  let db: typeof import('../../shared/prisma.js').prisma;
  let iam: import('./iam.service.js').IamService;
  let mfa: import('./mfa.service.js').MfaService;
  let mailer: ReturnType<typeof import('./mailer.js').createMemoryMailer>;

  const step = () => Math.floor(clock.getTime() / STEP_MS);
  const codeFor = (secret: string, offset = 0) => totpCode(base32Decode(secret), step() + offset);
  const advance = (ms: number) => (clock = new Date(clock.getTime() + ms));
  const rejectsWith = (promise: Promise<unknown>, code: string) => assert.rejects(promise, (e: { code?: string }) => e.code === code, `se esperaba ${code}`);
  const lastToken = () => new URL(/https?:\/\/\S+/.exec(mailer.sent.at(-1)!.text)![0]).searchParams.get('token')!;

  async function userWithMfa(email: string) {
    await iam.register({ email, password: PASSWORD, displayName: 'Ana', termsVersion: '1' });
    await iam.verifyEmail(lastToken());
    const first = await iam.login({ email, password: PASSWORD, remember: true });
    assert.ok(!('mfaRequired' in first));
    const userId = first.user.id;
    const { secret } = await mfa.beginSetup(userId, PASSWORD);
    const { recoveryCodes } = await mfa.enable(userId, codeFor(secret));
    return { email, userId, secret, recoveryCodes };
  }
  const startLogin = async (email: string, remember = true) => {
    const result = await iam.login({ email, password: PASSWORD, remember });
    assert.ok('mfaRequired' in result, 'debía pedir el segundo factor');
    return result.challenge;
  };

  before(async () => {
    h = await bootstrap();
    db = (await import('../../shared/prisma.js')).prisma;
    const { createIamService } = await import('./iam.service.js');
    const { createMfaService } = await import('./mfa.service.js');
    const { createMemoryMailer } = await import('./mailer.js');
    const { createAccessTokenSigner } = await import('./tokens.js');
    mailer = createMemoryMailer();
    mfa = createMfaService({ prisma: db, encryptionKey: 'clave-de-pruebas-del-cifrado', now: () => clock });
    iam = createIamService({
      prisma: db,
      signer: await createAccessTokenSigner({ issuer: 'aghhabitu-iam', audience: 'aghhabitu' }),
      mailer,
      appUrl: 'https://docs.test',
      mfa,
      challengeSecret: 'secreto-del-desafio-de-pruebas',
      now: () => clock,
    });
  });
  after(async () => {
    await h.stop();
  });

  test('activar: exige la contraseña, el secreto se guarda cifrado y solo se activa con un código correcto', async () => {
    await iam.register({ email: 'ana@example.com', password: PASSWORD, displayName: 'Ana', termsVersion: '1' });
    await iam.verifyEmail(lastToken());
    const session = await iam.login({ email: 'ana@example.com', password: PASSWORD, remember: true });
    assert.ok(!('mfaRequired' in session));
    const userId = session.user.id;

    await rejectsWith(mfa.beginSetup(userId, WRONG_PASSWORD), 'REAUTH_FAILED');
    const { secret, otpauthUrl } = await mfa.beginSetup(userId, PASSWORD);
    assert.match(otpauthUrl, /^otpauth:\/\/totp\/AGHHabitu:ana%40example\.com\?secret=/);
    const stored = await db.iamUserMfa.findUniqueOrThrow({ where: { UserId: userId } });
    assert.ok(!stored.SecretEnc.includes(secret), 'el secreto no está en claro');
    assert.equal(stored.EnabledAt, null);
    assert.deepEqual(await mfa.status(userId), { enabled: false, recoveryCodesLeft: 0 });

    await rejectsWith(mfa.enable(userId, '000000'), 'MFA_CODE_INVALID');
    const { recoveryCodes } = await mfa.enable(userId, codeFor(secret));
    assert.equal(recoveryCodes.length, 10);
    assert.ok(recoveryCodes.every((c) => /^[0-9a-f]{5}-[0-9a-f]{5}$/.test(c)));
    assert.equal(new Set(recoveryCodes).size, 10);
    assert.equal(await db.iamMfaRecoveryCode.count({ where: { UserId: userId, CodeHash: recoveryCodes[0] } }), 0, 'solo se guarda el hash');
    assert.deepEqual(await mfa.status(userId), { enabled: true, recoveryCodesLeft: 10 });
    await rejectsWith(mfa.beginSetup(userId, PASSWORD), 'MFA_ALREADY_ENABLED');
    await rejectsWith(mfa.enable(userId, '123456'), 'MFA_NOT_PENDING');
  });

  test('con el segundo factor activo el login no abre sesión hasta validar el código', async () => {
    const u = await userWithMfa('bea@example.com');
    advance(STEP_MS);
    const challenge = await startLogin(u.email);
    const sessionsBefore = await db.iamSession.count({ where: { UserId: u.userId } });
    const session = await iam.completeMfaLogin(challenge, codeFor(u.secret));
    assert.equal(session.user.id, u.userId);
    assert.ok(session.accessToken && session.refreshToken);
    assert.equal(await db.iamSession.count({ where: { UserId: u.userId } }), sessionsBefore + 1);
  });

  test('un código TOTP no se puede reutilizar (ni siquiera con dos peticiones a la vez)', async () => {
    const u = await userWithMfa('carla@example.com');
    advance(STEP_MS);
    const code = codeFor(u.secret);
    const [a, b] = [await startLogin(u.email), await startLogin(u.email)];
    const results = await Promise.allSettled([iam.completeMfaLogin(a, code), iam.completeMfaLogin(b, code)]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    await rejectsWith(iam.completeMfaLogin(await startLogin(u.email), code), 'MFA_CODE_INVALID');
    advance(STEP_MS);
    assert.ok((await iam.completeMfaLogin(await startLogin(u.email), codeFor(u.secret))).accessToken);
  });

  test('el desafío: manipulado, de otro usuario o caducado se rechaza; el código incorrecto también', async () => {
    const u = await userWithMfa('dani@example.com');
    advance(STEP_MS);
    const challenge = await startLogin(u.email);
    const [payload, signature] = challenge.split('.');
    const forged = Buffer.from(JSON.stringify({ u: '00000000-0000-4000-8000-000000000000', r: true, e: clock.getTime() + 60_000 })).toString('base64url');
    await rejectsWith(iam.completeMfaLogin(`${forged}.${signature}`, codeFor(u.secret)), 'MFA_CODE_INVALID');
    await rejectsWith(iam.completeMfaLogin(`${payload}.${signature!.slice(0, -2)}AA`, codeFor(u.secret)), 'MFA_CODE_INVALID');
    await rejectsWith(iam.completeMfaLogin('basura', codeFor(u.secret)), 'MFA_CODE_INVALID');
    await rejectsWith(iam.completeMfaLogin(challenge, '000000'), 'MFA_CODE_INVALID');
    advance(6 * 60_000);
    await rejectsWith(iam.completeMfaLogin(challenge, codeFor(u.secret)), 'MFA_CODE_INVALID');
  });

  test('un código de recuperación sirve una sola vez', async () => {
    const u = await userWithMfa('eva@example.com');
    const [first] = u.recoveryCodes;
    advance(STEP_MS);
    assert.ok((await iam.completeMfaLogin(await startLogin(u.email), first!.toUpperCase().replace('-', ' '))).accessToken, 'se normaliza mayúsculas y separador');
    await rejectsWith(iam.completeMfaLogin(await startLogin(u.email), first!), 'MFA_CODE_INVALID');
    assert.equal((await mfa.status(u.userId)).recoveryCodesLeft, 9);
  });

  test('tras 5 fallos en 10 minutos se bloquea aunque el código sea correcto, y se libera con el tiempo', async () => {
    const u = await userWithMfa('fer@example.com');
    advance(STEP_MS);
    const challenge = await startLogin(u.email);
    for (let i = 0; i < 5; i++) await rejectsWith(iam.completeMfaLogin(challenge, '000000'), 'MFA_CODE_INVALID');
    await rejectsWith(iam.completeMfaLogin(challenge, codeFor(u.secret)), 'MFA_LOCKED');
    advance(11 * 60_000);
    assert.ok((await iam.completeMfaLogin(await startLogin(u.email), codeFor(u.secret))).accessToken);
  });

  test('desactivar exige contraseña y un código; después el login vuelve a ser de un paso y se borran los códigos', async () => {
    const u = await userWithMfa('gala@example.com');
    advance(STEP_MS);
    await rejectsWith(mfa.disable(u.userId, WRONG_PASSWORD, codeFor(u.secret)), 'REAUTH_FAILED');
    await rejectsWith(mfa.disable(u.userId, PASSWORD, '000000'), 'MFA_CODE_INVALID');
    await mfa.disable(u.userId, PASSWORD, codeFor(u.secret));
    assert.deepEqual(await mfa.status(u.userId), { enabled: false, recoveryCodesLeft: 0 });
    assert.equal(await db.iamMfaRecoveryCode.count({ where: { UserId: u.userId } }), 0);
    const session = await iam.login({ email: u.email, password: PASSWORD, remember: true });
    assert.ok(!('mfaRequired' in session));
  });

  test('regenerar los códigos de recuperación invalida los anteriores', async () => {
    const u = await userWithMfa('hugo@example.com');
    advance(STEP_MS);
    const fresh = await mfa.regenerateRecoveryCodes(u.userId, PASSWORD, codeFor(u.secret));
    assert.equal(fresh.length, 10);
    advance(STEP_MS);
    await rejectsWith(iam.completeMfaLogin(await startLogin(u.email), u.recoveryCodes[0]!), 'MFA_CODE_INVALID');
    assert.ok((await iam.completeMfaLogin(await startLogin(u.email), fresh[0]!)).accessToken);
  });

  test('HTTP: el desafío no vale como token de acceso y el flujo completo abre la sesión con cookie', async () => {
    const post = (url: string, payload?: object, headers?: Record<string, string>) => h.app.inject({ method: 'POST', url, payload, headers });
    const mail = () => new URL(/https?:\/\/\S+/.exec(h.mailer.sent.at(-1)!.text)![0]).searchParams.get('token')!;
    await post('/api/v1/auth/register', { email: 'iris@example.com', password: PASSWORD, displayName: 'Iris', acceptTerms: true });
    await post('/api/v1/auth/verify-email', { token: mail() });
    const login = await post('/api/v1/auth/login', { email: 'iris@example.com', password: PASSWORD });
    const auth = { authorization: `Bearer ${login.json().data.accessToken}` };

    const setup = await post('/api/v1/auth/mfa/setup', { password: PASSWORD }, auth);
    assert.equal(setup.statusCode, 200, setup.body);
    const secret = setup.json().data.secret as string;
    const now = Date.now();
    const enable = await post('/api/v1/auth/mfa/enable', { code: totpCode(base32Decode(secret), Math.floor(now / STEP_MS)) }, auth);
    assert.equal(enable.statusCode, 200, enable.body);
    assert.equal(enable.json().data.recoveryCodes.length, 10);

    const second = await post('/api/v1/auth/login', { email: 'iris@example.com', password: PASSWORD });
    assert.equal(second.statusCode, 200);
    const { mfaRequired, challenge, accessToken } = second.json().data;
    assert.equal(mfaRequired, true);
    assert.equal(accessToken, undefined, 'sin sesión hasta validar el código');
    assert.equal(second.cookies.length, 0);
    const asBearer = await h.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { authorization: `Bearer ${challenge}` } });
    assert.equal(asBearer.statusCode, 401, 'el desafío no es un token de acceso');

    assert.equal((await post('/api/v1/auth/login/mfa', { challenge, code: '000000' })).statusCode, 401);
    const done = await post('/api/v1/auth/login/mfa', { challenge, code: totpCode(base32Decode(secret), Math.floor(now / STEP_MS) + 1) });
    assert.equal(done.statusCode, 200, done.body);
    assert.ok(done.json().data.accessToken);
    assert.equal((done.cookies as { name: string }[]).some((c) => c.name === 'aghhabitu_refresh'), true);
    assert.deepEqual((await h.app.inject({ method: 'GET', url: '/api/v1/auth/mfa', headers: { authorization: `Bearer ${done.json().data.accessToken}` } })).json().data, { enabled: true, recoveryCodesLeft: 10 });
  });
});
