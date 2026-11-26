import type { Db as Database } from '../../shared/prisma';
import { ForbiddenError, UnauthorizedError } from '../../platform/errors';
import type { GoogleProfile, GoogleVerifier } from './google';
import { normalizeEmail } from './mailer';
import type { RequestContext, SessionTokens } from './iam.service';

type Db = Pick<Database, 'iamUser' | 'iamAccount' | 'iamAccountMember' | 'iamUserIdentity' | 'iamUserPreference' | 'iamSession' | 'iamEvent' | '$transaction'>;

export interface GoogleAuthDeps {
  prisma: Db;
  verifier: GoogleVerifier;
  /** Abre la sesión (cookie de refresh incluida) de un usuario ya autenticado por otro medio. */
  startSession: (userId: string, remember: boolean, context: RequestContext) => Promise<SessionTokens>;
  now?: () => Date;
}

/**
 * Se vincula siempre por `sub` de Google, nunca por el correo, y solo si Google confirma el correo. Si el correo ya tenía una cuenta
 * local sin confirmar, pierde su contraseña y se cierran sus sesiones (impide el «pre-hijacking» de la cuenta).
 */
export function createGoogleAuthService(deps: GoogleAuthDeps) {
  const { prisma } = deps;
  const now = deps.now ?? (() => new Date());

  async function createUser(profile: GoogleProfile, emailNormalized: string) {
    const displayName = (profile.name?.trim() || profile.email.split('@')[0]!).slice(0, 100);
    return prisma.$transaction(async (tx) => {
      const user = await tx.iamUser.create({
        data: { Email: profile.email, EmailNormalized: emailNormalized, PasswordHash: null, DisplayName: displayName, Status: 'active', EmailVerifiedAt: now(), TermsAcceptedAt: now(), TermsVersion: '1' },
      });
      const account = await tx.iamAccount.create({ data: { Name: displayName, CreatedBy: user.Id } });
      await tx.iamAccountMember.create({ data: { AccountId: account.Id, UserId: user.Id, Role: 'admin', IsPrimary: true } });
      await tx.iamUserPreference.create({ data: { UserId: user.Id } });
      await tx.iamUserIdentity.create({ data: { UserId: user.Id, Provider: 'google', ProviderSubject: profile.subject, EmailAtLink: profile.email } });
      return user;
    });
  }

  async function linkToExisting(user: { Id: string; Status: string; EmailVerifiedAt: Date | null }, profile: GoogleProfile): Promise<void> {
    const wasVerified = user.EmailVerifiedAt !== null && user.Status !== 'pending';
    await prisma.$transaction(async (tx) => {
      await tx.iamUserIdentity.create({ data: { UserId: user.Id, Provider: 'google', ProviderSubject: profile.subject, EmailAtLink: profile.email } });
      if (!wasVerified) await tx.iamUser.update({ where: { Id: user.Id }, data: { PasswordHash: null, EmailVerifiedAt: now(), Status: user.Status === 'pending' ? 'active' : user.Status } });
    });
    if (!wasVerified) await prisma.iamSession.updateMany({ where: { UserId: user.Id, RevokedAt: null }, data: { RevokedAt: now(), RevokedReason: 'google_takeover_guard' } });
  }

  return {
    async login(input: { code: string; nonce?: string; remember: boolean }, context: RequestContext): Promise<SessionTokens> {
      const profile = await deps.verifier.verifyCode(input.code, input.nonce);
      if (!profile.emailVerified) throw new UnauthorizedError('Google no ha confirmado ese correo', 'GOOGLE_EMAIL_NOT_VERIFIED');

      const identity = await prisma.iamUserIdentity.findUnique({ where: { Provider_ProviderSubject: { Provider: 'google', ProviderSubject: profile.subject } } });
      let userId = identity?.UserId;
      if (!userId) {
        const emailNormalized = normalizeEmail(profile.email);
        const existing = await prisma.iamUser.findUnique({ where: { EmailNormalized: emailNormalized } });
        if (existing && (existing.Status === 'suspended' || existing.DeletedAt)) throw new ForbiddenError('No se puede iniciar sesión con esta cuenta', 'USER_SUSPENDED');
        if (existing) await linkToExisting(existing, profile);
        userId = existing ? existing.Id : (await createUser(profile, emailNormalized)).Id;
      }
      const user = await prisma.iamUser.findUniqueOrThrow({ where: { Id: userId } });
      if (user.Status !== 'active' || user.DeletedAt) throw new ForbiddenError('No se puede iniciar sesión con esta cuenta', 'USER_SUSPENDED');
      return deps.startSession(user.Id, input.remember, context);
    },
  };
}

export type GoogleAuthService = ReturnType<typeof createGoogleAuthService>;
