import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { Harness, bootstrap } from '../../test/harness';
import { sha256Hex } from './tokens';

const PASSWORD = 'una-contraseña-larga-y-buena'; // secret-guard: allow
const WRONG_PASSWORD = 'incorrecta-incorrecta-1'; // secret-guard: allow
const NEW_PASSWORD = 'otra-contraseña-larga-y-nueva-77'; // secret-guard: allow

describe('IAM: correcciones de la revisión (autoridad en BD, reauth con tope, invitaciones)', () => {
  let h: Harness;
  let db: typeof import('../../shared/prisma.js').prisma;
  let iam: import('./iam.service.js').IamService;
  let accounts: import('./accounts.service.js').AccountsService;
  let mailer: ReturnType<typeof import('./mailer.js').createMemoryMailer>;

  const rejectsWith = (promise: Promise<unknown>, code: string) => assert.rejects(promise, (e: { code?: string }) => e.code === code, `se esperaba ${code}`);
  const lastToken = () => new URL(/https?:\/\/\S+/.exec(mailer.sent.at(-1)!.text)![0]).searchParams.get('token')!;
  async function signUp(email: string) {
    await iam.register({ email, password: PASSWORD, displayName: email.split('@')[0]!, termsVersion: '1' });
    await iam.verifyEmail(lastToken());
    const session = await iam.login({ email, password: PASSWORD, remember: true });
    assert.ok(!('mfaRequired' in session));
    return { userId: session.user.id, accountId: session.activeAccountId! };
  }

  before(async () => {
    h = await bootstrap();
    db = (await import('../../shared/prisma.js')).prisma;
    const { createIamService } = await import('./iam.service.js');
    const { createAccountsService } = await import('./accounts.service.js');
    const { createMemoryMailer } = await import('./mailer.js');
    const { createAccessTokenSigner } = await import('./tokens.js');
    mailer = createMemoryMailer();
    iam = createIamService({ prisma: db, signer: await createAccessTokenSigner({ issuer: 'aghhabitu-iam', audience: 'aghhabitu' }), mailer, appUrl: 'https://docs.test' });
    accounts = createAccountsService({ prisma: db, mailer, appUrl: 'https://docs.test' });
  });
  after(async () => {
    await h.stop();
  });

  test('un usuario suspendido o dado de baja deja de ser válido aunque su token siga vigente', async () => {
    const ana = await signUp('ana-live@example.com');
    await iam.assertActive(ana.userId);
    await db.iamUser.update({ where: { Id: ana.userId }, data: { Status: 'suspended' } });
    await rejectsWith(iam.assertActive(ana.userId), 'TOKEN_INVALID');
    await db.iamUser.update({ where: { Id: ana.userId }, data: { Status: 'active', DeletedAt: new Date() } });
    await rejectsWith(iam.assertActive(ana.userId), 'TOKEN_INVALID');
  });

  test('la reautenticación se bloquea tras 5 fallos por usuario, también con la contraseña correcta', async () => {
    const bea = await signUp('bea-lock@example.com');
    for (let i = 0; i < 5; i++) await rejectsWith(iam.changePassword(bea.userId, WRONG_PASSWORD, NEW_PASSWORD), 'INVALID_CREDENTIALS');
    await rejectsWith(iam.changePassword(bea.userId, PASSWORD, NEW_PASSWORD), 'REAUTH_LOCKED');
    const failures = await db.iamEvent.count({ where: { UserId: bea.userId, EventType: 'reauth_failed' } });
    assert.equal(failures, 5, 'cada fallo queda auditado');
  });

  test('aceptar una invitación antigua no degrada a quien ya es miembro con más rol', async () => {
    const admin = await signUp('admin-inv@example.com');
    const guest = await signUp('guest-inv@example.com');
    await accounts.invite(admin.accountId, admin.userId, 'guest-inv@example.com');
    const first = lastToken();
    await accounts.acceptInvitation(guest.userId, first);
    await accounts.changeRole(admin.accountId, admin.userId, guest.userId, 'user', PASSWORD);
    await db.iamAccountInvitation.updateMany({ where: { TokenHash: sha256Hex(first) }, data: { ConsumedAt: null } });
    await accounts.acceptInvitation(guest.userId, first);
    const member = await db.iamAccountMember.findUniqueOrThrow({ where: { AccountId_UserId: { AccountId: admin.accountId, UserId: guest.userId } } });
    assert.equal(member.Role, 'user');
  });

  test('registrar un correo ya existente responde sin error y envía el aviso sin esperar al transporte', async () => {
    await signUp('dup@example.com');
    const before = mailer.sent.length;
    await iam.register({ email: 'dup@example.com', password: PASSWORD, displayName: 'otra', termsVersion: '1' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(mailer.sent.length, before + 1);
    assert.equal(mailer.sent.at(-1)!.subject, 'Ya tienes una cuenta');
  });

  test('registrarse de nuevo con una cuenta sin confirmar reenvía el enlace de confirmación y no cambia la contraseña', async () => {
    await iam.register({ email: 'pendiente@example.com', password: PASSWORD, displayName: 'P', termsVersion: '1' });
    const first = lastToken();
    await iam.register({ email: 'pendiente@example.com', password: NEW_PASSWORD, displayName: 'P', termsVersion: '1' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(mailer.sent.at(-1)!.subject, 'Confirma tu correo');
    const second = lastToken();
    assert.notEqual(second, first);
    await rejectsWith(iam.verifyEmail(first), 'TOKEN_INVALID');
    await iam.verifyEmail(second);
    await rejectsWith(iam.login({ email: 'pendiente@example.com', password: NEW_PASSWORD, remember: false }), 'INVALID_CREDENTIALS');
    const session = await iam.login({ email: 'pendiente@example.com', password: PASSWORD, remember: false });
    assert.ok(!('mfaRequired' in session));
  });
});
