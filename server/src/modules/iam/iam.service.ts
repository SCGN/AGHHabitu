import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { Db as Database } from '../../shared/prisma';
import { defaultCapabilities } from '../../platform/contracts/capabilities';
import { BadRequestError, ConflictError, ForbiddenError, UnauthorizedError } from '../../platform/errors';
import { DELETION_GRACE_DAYS } from './privacy.service';
import { consoleMailer, normalizeEmail, trialKey, type Mailer } from './mailer';
import { reauthenticate } from './reauth';
import { recordAuditEvent } from '../../shared/audit-outbox';
import { hashPassword, passwordProblem, verifyAgainstDecoy, verifyPassword } from './password';
import { newOpaqueToken, sha256Hex, type AccessTokenSigner } from './tokens';

export const ACCESS_TTL_SECONDS = 15 * 60;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const VERIFY_TOKEN_TTL_MS = 24 * HOUR_MS;
const RESET_TOKEN_TTL_MS = HOUR_MS;
const SESSION_IDLE_REMEMBER_DAYS = 180;
const SESSION_IDLE_BROWSER_MS = 12 * HOUR_MS;
/** Ventana en la que un refresh ya rotado se admite otra vez: cubre respuestas perdidas y renovaciones simultáneas (pestañas, iframes). */
const REFRESH_REUSE_GRACE_MS = 20_000;

type Db = Pick<Database, 'iamUser' | 'iamAccount' | 'iamAccountMember' | 'iamSession' | 'iamToken' | 'iamEvent' | 'iamUserPreference' | '$transaction'>;

export interface RequestContext {
  ip?: string;
  userAgent?: string;
}

export interface IamDeps {
  prisma: Db;
  signer: AccessTokenSigner;
  mailer?: Mailer;
  /** URL pública del cliente: los enlaces de los correos cuelgan de ella. */
  appUrl: string;
  /** Correo del Owner raíz: quien se registre con él recibe el rol. */
  ownerEmail?: string;
  now?: () => Date;
  /** Sal con la que se anonimiza la IP en la auditoría. */
  ipPepper?: string;
  /** Segundo factor: si el usuario lo tiene activo, el login exige un código antes de abrir sesión. */
  mfa?: { isEnabled(userId: string): Promise<boolean>; verifySecondFactor(userId: string, code: string): Promise<boolean> };
  /** Comprueba si una contraseña nueva está en filtraciones conocidas. */
  isPwned?: (password: string) => Promise<boolean>;
  /** Secreto con el que se firman los desafíos del segundo factor. */
  challengeSecret?: string;
}

export interface MfaRequired {
  mfaRequired: true;
  /** Desafío firmado de 5 minutos: solo sirve para `completeMfaLogin`, nunca como token de acceso. */
  challenge: string;
}

export const isMfaRequired = (result: SessionTokens | MfaRequired): result is MfaRequired => 'mfaRequired' in result;

const MFA_CHALLENGE_TTL_MS = 5 * 60_000;
const MFA_MAX_FAILURES = 5;
const MFA_FAILURE_WINDOW_MS = 10 * 60_000;

export interface AccountSummary {
  id: string;
  name: string;
  role: string;
  isPrimary: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  isOwner: boolean;
  emailVerified: boolean;
  /** Foto de perfil que emite el host; `null` muestra las iniciales. */
  avatarUrl: string | null;
  accounts: AccountSummary[];
}

export interface SessionTokens {
  accessToken: string;
  expiresIn: number;
  /** Token opaco del refresh: solo viaja por la cookie HttpOnly; nunca se guarda sin hash. */
  refreshToken: string;
  refreshMaxAgeMs: number | null;
  user: UserProfile;
  activeAccountId: string | null;
}

export interface RegisterInput {
  email: string;
  password: string;
  displayName: string;
  termsVersion: string;
}

export interface LoginInput {
  email: string;
  password: string;
  remember: boolean;
}

/** Roles de cuenta → capacidades de la app (lista explícita para todos los roles). */
const APP_KEY_FOR_CAPABILITIES = 'gradualhq-habitu';
export function capabilitiesOfRole(role: string): string[] | undefined {
  // Habitu falla cerrado: un token sin `caps` no concede nada, así que el propietario y los administradores llevan la lista completa.
  if (role === 'owner' || role === 'admin') return defaultCapabilities(APP_KEY_FOR_CAPABILITIES, 'admin');
  return defaultCapabilities(APP_KEY_FOR_CAPABILITIES, role === 'viewer' ? 'viewer' : 'user');
}

const INVALID_CREDENTIALS = 'Correo o contraseña incorrectos';

export function createIamService(deps: IamDeps) {
  const { prisma, signer } = deps;
  const mailer = deps.mailer ?? consoleMailer;
  const now = deps.now ?? (() => new Date());
  const ipPepper = deps.ipPepper ?? 'aghhabitu';
  /** Política completa de contraseñas nuevas: longitud y reglas básicas, y después las filtraciones conocidas. */
  async function weakness(password: string, email: string): Promise<string | null> {
    const problem = passwordProblem(password, email);
    if (problem) return problem;
    return (await deps.isPwned?.(password)) ? 'Esa contraseña aparece en filtraciones conocidas: elige otra' : null;
  }
  const challengeSecret = deps.challengeSecret ?? ipPepper;
  const sign = (payload: string) => createHmac('sha256', challengeSecret).update(`mfa-challenge|${payload}`).digest('base64url');
  const hashIp = (ip?: string) => (ip ? createHash('sha256').update(`${ipPepper}|${ip}`).digest('hex') : undefined);

  async function audit(type: string, userId: string | null, context: RequestContext, metadata: Prisma.InputJsonObject = {}): Promise<void> {
    await recordAuditEvent({ userId, eventType: type, createdAt: now(), ipHash: hashIp(context.ip), userAgent: context.userAgent?.slice(0, 255), metadata });
  }

  /** Iniciar sesión (con segundo factor si lo hay) dentro del plazo deshace la baja: la cuenta vuelve a estar activa. */
  async function cancelDeletion(userId: string, context: RequestContext): Promise<void> {
    await prisma.iamAccount.updateMany({ where: { CreatedBy: userId, Status: 'trashed', TrashReason: 'user_deleted' }, data: { Status: 'active', TrashReason: null, TrashedAt: null } });
    await prisma.iamUser.update({ where: { Id: userId }, data: { DeletedAt: null } });
    await audit('user_deletion_cancelled', userId, context);
  }

  /** El envío no se espera: la respuesta no debe tardar más cuando el correo existe. Un fallo de transporte se registra, no se propaga. */
  function deliver(mail: Parameters<Mailer['send']>[0]): void {
    void Promise.resolve(mailer.send(mail)).catch((error: unknown) => console.error('[iam] correo no enviado', error instanceof Error ? error.message : error));
  }

  async function profileOf(userId: string): Promise<UserProfile> {
    const user = await prisma.iamUser.findUniqueOrThrow({
      where: { Id: userId },
      include: { Memberships: { where: { RemovedAt: null, Account: { Status: 'active' } }, include: { Account: true }, orderBy: { JoinedAt: 'asc' } } },
    });
    return {
      id: user.Id,
      email: user.Email,
      displayName: user.DisplayName,
      isOwner: user.IsOwner,
      emailVerified: user.EmailVerifiedAt !== null,
      avatarUrl: user.AvatarUrl,
      accounts: user.Memberships.map((m) => ({ id: m.AccountId, name: m.Account.Name, role: m.Role, isPrimary: m.IsPrimary })),
    };
  }

  async function issueAccessToken(profile: UserProfile, accountId: string | null): Promise<string> {
    const account = profile.accounts.find((a) => a.id === accountId);
    const role = account ? (profile.isOwner ? 'owner' : account.role) : undefined;
    return signer.sign(
      {
        sub: profile.id,
        email: profile.email,
        name: profile.displayName || undefined,
        ...(account && role ? { org: account.id, orgSlug: account.id, role, caps: capabilitiesOfRole(role) } : {}),
      },
      ACCESS_TTL_SECONDS,
    );
  }

  const isWithinReuseGrace = (rotatedAt: Date): boolean => now().getTime() - rotatedAt.getTime() <= REFRESH_REUSE_GRACE_MS;

  async function rotatedWithinReuseGrace(sessionId: string): Promise<boolean> {
    const current = await prisma.iamSession.findUnique({ where: { Id: sessionId }, select: { RotatedAt: true, RevokedAt: true } });
    return Boolean(current?.RotatedAt && !current.RevokedAt && isWithinReuseGrace(current.RotatedAt));
  }

  async function openSession(userId: string, remember: boolean, context: RequestContext, familyId?: string, accountId?: string | null): Promise<SessionTokens> {
    const profile = await profileOf(userId);
    const active = (accountId ? profile.accounts.find((a) => a.id === accountId) : undefined) ?? profile.accounts.find((a) => a.isPrimary) ?? profile.accounts[0];
    const refreshToken = newOpaqueToken();
    const idleMs = remember ? SESSION_IDLE_REMEMBER_DAYS * DAY_MS : SESSION_IDLE_BROWSER_MS;
    await prisma.iamSession.create({
      data: {
        UserId: userId,
        FamilyId: familyId ?? crypto.randomUUID(),
        TokenHash: sha256Hex(refreshToken),
        Remember: remember,
        IdleExpiresAt: new Date(now().getTime() + idleMs),
        ActiveAccountId: active?.id ?? null,
        IpHash: hashIp(context.ip),
        UserAgent: context.userAgent?.slice(0, 255),
      },
    });
    return {
      accessToken: await issueAccessToken(profile, active?.id ?? null),
      expiresIn: ACCESS_TTL_SECONDS,
      refreshToken,
      refreshMaxAgeMs: remember ? idleMs : null,
      user: profile,
      activeAccountId: active?.id ?? null,
    };
  }

  async function createOneTimeToken(userId: string, purpose: 'verify_email' | 'reset_password', ttlMs: number): Promise<string> {
    await prisma.iamToken.updateMany({ where: { UserId: userId, Purpose: purpose, ConsumedAt: null }, data: { ConsumedAt: now() } });
    const token = newOpaqueToken();
    await prisma.iamToken.create({ data: { UserId: userId, Purpose: purpose, TokenHash: sha256Hex(token), ExpiresAt: new Date(now().getTime() + ttlMs) } });
    return token;
  }

  async function consumeOneTimeToken(token: string, purpose: 'verify_email' | 'reset_password') {
    const hash = sha256Hex(token);
    const { count } = await prisma.iamToken.updateMany({
      where: { TokenHash: hash, Purpose: purpose, ConsumedAt: null, ExpiresAt: { gt: now() } },
      data: { ConsumedAt: now() },
    });
    if (count !== 1) throw new BadRequestError('El enlace no es válido o ha caducado', 'TOKEN_INVALID');
    return prisma.iamToken.findUniqueOrThrow({ where: { TokenHash: hash } });
  }

  async function revokeAllSessions(userId: string, reason: string): Promise<void> {
    await prisma.iamSession.updateMany({ where: { UserId: userId, RevokedAt: null }, data: { RevokedAt: now(), RevokedReason: reason } });
  }

  const link = (path: string, token: string) => `${deps.appUrl.replace(/\/$/, '')}/${path}?token=${encodeURIComponent(token)}`;

  return {
    /** Alta: usuario, su cuenta propia (Admin y titular) y preferencias. La respuesta es idéntica exista o no el correo (sin enumeración). */
    async register(input: RegisterInput, context: RequestContext = {}): Promise<void> {
      const email = input.email.trim();
      const emailNormalized = normalizeEmail(email);
      const problem = await weakness(input.password, emailNormalized);
      if (problem) throw new BadRequestError(problem, 'WEAK_PASSWORD');

      const existing = await prisma.iamUser.findUnique({ where: { EmailNormalized: emailNormalized } });
      if (existing) {
        await audit('register_duplicate', existing.Id, context);
        await hashPassword(input.password); // mismo coste que un registro nuevo: la latencia no delata la cuenta
        if (existing.Status === 'pending' && !existing.DeletedAt) {
          // Cuenta sin confirmar (el correo no llegó o caducó): se reenvía el enlace. La contraseña guardada no se toca.
          const token = await createOneTimeToken(existing.Id, 'verify_email', VERIFY_TOKEN_TTL_MS);
          deliver({ to: email, subject: 'Confirma tu correo', text: `Confirma tu cuenta: ${link('verify-email', token)}` });
          return;
        }
        deliver({
          to: email,
          subject: 'Ya tienes una cuenta',
          text: `Alguien ha intentado registrarse con este correo. Si fuiste tú, inicia sesión o recupera tu contraseña: ${deps.appUrl}`,
        });
        return;
      }

      const passwordHash = await hashPassword(input.password);
      const isOwner = deps.ownerEmail !== undefined && normalizeEmail(deps.ownerEmail) === emailNormalized;
      const displayName = input.displayName.trim();
      const user = await prisma.$transaction(async (tx) => {
        const created = await tx.iamUser.create({
          data: {
            Email: email,
            EmailNormalized: emailNormalized,
            PasswordHash: passwordHash,
            DisplayName: displayName,
            IsOwner: isOwner,
            Status: 'pending',
            TrialKey: trialKey(email),
            TermsAcceptedAt: now(),
            TermsVersion: input.termsVersion,
          },
        });
        const account = await tx.iamAccount.create({ data: { Name: displayName || emailNormalized.split('@')[0]!, CreatedBy: created.Id } });
        await tx.iamAccountMember.create({ data: { AccountId: account.Id, UserId: created.Id, Role: 'admin', IsPrimary: true } });
        await tx.iamUserPreference.create({ data: { UserId: created.Id } });
        return created;
      });
      const token = await createOneTimeToken(user.Id, 'verify_email', VERIFY_TOKEN_TTL_MS);
      await audit('register', user.Id, context);
      await mailer.send({ to: email, subject: 'Confirma tu correo', text: `Confirma tu cuenta: ${link('verify-email', token)}` });
    },

    async verifyEmail(token: string, context: RequestContext = {}): Promise<void> {
      const row = await consumeOneTimeToken(token, 'verify_email');
      await prisma.iamUser.updateMany({ where: { Id: row.UserId, Status: 'pending' }, data: { Status: 'active' } });
      await prisma.iamUser.update({ where: { Id: row.UserId }, data: { EmailVerifiedAt: now() } });
      await audit('email_verified', row.UserId, context);
    },

    async login(input: LoginInput, context: RequestContext = {}): Promise<SessionTokens | MfaRequired> {
      const user = await prisma.iamUser.findUnique({ where: { EmailNormalized: normalizeEmail(input.email) } });
      const valid = user?.PasswordHash ? await verifyPassword(user.PasswordHash, input.password) : (await verifyAgainstDecoy(input.password), false);
      const recoverable = user?.DeletedAt != null && user.DeletedAt.getTime() + DELETION_GRACE_DAYS * DAY_MS > now().getTime();
      if (!user || !valid || (user.DeletedAt && !recoverable)) {
        await audit('login_failed', user?.Id ?? null, context);
        throw new UnauthorizedError(INVALID_CREDENTIALS, 'INVALID_CREDENTIALS');
      }
      if (user.Status === 'pending') throw new ForbiddenError('Confirma tu correo antes de iniciar sesión', 'EMAIL_NOT_VERIFIED');
      if (user.Status === 'suspended') throw new ForbiddenError('Tu cuenta está suspendida', 'USER_SUSPENDED');
      if (await deps.mfa?.isEnabled(user.Id)) {
        const payload = Buffer.from(JSON.stringify({ u: user.Id, r: input.remember, e: now().getTime() + MFA_CHALLENGE_TTL_MS })).toString('base64url');
        return { mfaRequired: true, challenge: `${payload}.${sign(payload)}` };
      }
      if (recoverable) await cancelDeletion(user.Id, context);
      await prisma.iamUser.update({ where: { Id: user.Id }, data: { LastLoginAt: now() } });
      await audit('login', user.Id, context);
      return openSession(user.Id, input.remember, context);
    },

    /** Segundo paso del login: el desafío firmado más un código TOTP o de recuperación. Tras 5 fallos en 10 minutos se bloquea. */
    /** Sesión para quien ya se ha identificado por otro medio (Google). */
    async startSessionFor(userId: string, remember: boolean, context: RequestContext = {}, options: { method?: string; accountId?: string } = {}): Promise<SessionTokens> {
      await prisma.iamUser.update({ where: { Id: userId }, data: { LastLoginAt: now() } });
      await audit(`login_${options.method ?? 'google'}`, userId, context);
      return openSession(userId, remember, context, undefined, options.accountId);
    },

    async completeMfaLogin(challenge: string, code: string, context: RequestContext = {}): Promise<SessionTokens> {
      const invalid = () => new UnauthorizedError('El código no es correcto o el desafío ha caducado', 'MFA_CODE_INVALID');
      const [payload, signature] = challenge.split('.');
      if (!payload || !signature || !deps.mfa) throw invalid();
      const expected = Buffer.from(sign(payload));
      const given = Buffer.from(signature);
      if (expected.length !== given.length || !timingSafeEqual(expected, given)) throw invalid();
      let claims: { u: string; r: boolean; e: number };
      try {
        claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      } catch {
        throw invalid();
      }
      if (claims.e <= now().getTime()) throw invalid();
      const failures = await prisma.iamEvent.count({ where: { UserId: claims.u, EventType: 'mfa_failed', CreatedAt: { gt: new Date(now().getTime() - MFA_FAILURE_WINDOW_MS) } } });
      if (failures >= MFA_MAX_FAILURES) throw new ForbiddenError('Demasiados intentos: espera unos minutos', 'MFA_LOCKED');
      if (!(await deps.mfa.verifySecondFactor(claims.u, code))) {
        await audit('mfa_failed', claims.u, context);
        throw invalid();
      }
      const user = await prisma.iamUser.findUniqueOrThrow({ where: { Id: claims.u } });
      const recoverable = user.DeletedAt != null && user.DeletedAt.getTime() + DELETION_GRACE_DAYS * DAY_MS > now().getTime();
      if (user.Status !== 'active' || (user.DeletedAt && !recoverable)) throw invalid();
      if (recoverable) await cancelDeletion(user.Id, context);
      await prisma.iamUser.update({ where: { Id: user.Id }, data: { LastLoginAt: now() } });
      await audit('login', user.Id, context);
      return openSession(user.Id, claims.r, context);
    },

    /** Renueva la sesión rotando el refresh. Reutilizar uno ya rotado delata un robo: se revoca toda la familia. */
    async refresh(refreshToken: string, context: RequestContext = {}): Promise<SessionTokens> {
      const hash = sha256Hex(refreshToken);
      const session = await prisma.iamSession.findUnique({ where: { TokenHash: hash } });
      if (!session) throw new UnauthorizedError('Sesión no válida', 'SESSION_INVALID');
      if (session.RevokedAt || (session.RotatedAt && !isWithinReuseGrace(session.RotatedAt))) {
        await prisma.iamSession.updateMany({ where: { FamilyId: session.FamilyId, RevokedAt: null }, data: { RevokedAt: now(), RevokedReason: 'reuse' } });
        await audit('refresh_reuse', session.UserId, context);
        throw new UnauthorizedError('Sesión no válida', 'SESSION_INVALID');
      }
      if (session.IdleExpiresAt <= now() || (session.AbsoluteExpiresAt && session.AbsoluteExpiresAt <= now())) {
        throw new UnauthorizedError('La sesión ha caducado', 'SESSION_EXPIRED');
      }
      const { count } = await prisma.iamSession.updateMany({ where: { Id: session.Id, RotatedAt: null, RevokedAt: null }, data: { RotatedAt: now(), LastUsedAt: now() } });
      if (count !== 1 && !(await rotatedWithinReuseGrace(session.Id))) throw new UnauthorizedError('Sesión no válida', 'SESSION_INVALID');
      const user = await prisma.iamUser.findUniqueOrThrow({ where: { Id: session.UserId } });
      if (user.Status !== 'active' || user.DeletedAt) throw new UnauthorizedError('Sesión no válida', 'SESSION_INVALID');
      const next = await openSession(session.UserId, session.Remember, context, session.FamilyId, session.ActiveAccountId);
      await prisma.iamSession.updateMany({ where: { Id: session.Id, ReplacedBy: null }, data: { ReplacedBy: (await prisma.iamSession.findUniqueOrThrow({ where: { TokenHash: sha256Hex(next.refreshToken) } })).Id } });
      return next;
    },

    /** Cambia la cuenta activa de la sesión: solo a una cuenta de la que el usuario es miembro. Devuelve un token de acceso para ella. */
    async switchAccount(refreshToken: string, accountId: string): Promise<{ accessToken: string; expiresIn: number; activeAccountId: string; user: UserProfile }> {
      const session = await prisma.iamSession.findUnique({ where: { TokenHash: sha256Hex(refreshToken) } });
      if (!session || session.RevokedAt || session.RotatedAt || session.IdleExpiresAt <= now()) throw new UnauthorizedError('Sesión no válida', 'SESSION_INVALID');
      const profile = await profileOf(session.UserId);
      if (!profile.accounts.some((a) => a.id === accountId)) throw new ForbiddenError('No perteneces a esa cuenta', 'NOT_A_MEMBER');
      await prisma.iamSession.update({ where: { Id: session.Id }, data: { ActiveAccountId: accountId } });
      return { accessToken: await issueAccessToken(profile, accountId), expiresIn: ACCESS_TTL_SECONDS, activeAccountId: accountId, user: profile };
    },

    async logout(refreshToken: string | undefined, context: RequestContext = {}): Promise<void> {
      if (!refreshToken) return;
      const session = await prisma.iamSession.findUnique({ where: { TokenHash: sha256Hex(refreshToken) } });
      if (!session) return;
      await prisma.iamSession.updateMany({ where: { FamilyId: session.FamilyId, RevokedAt: null }, data: { RevokedAt: now(), RevokedReason: 'logout' } });
      await audit('logout', session.UserId, context);
    },

    me: profileOf,

    /** El token firmado no basta: el usuario debe seguir activo y sin baja en la base de datos. */
    async assertActive(userId: string): Promise<void> {
      const user = await prisma.iamUser.findUnique({ where: { Id: userId }, select: { Status: true, DeletedAt: true } });
      if (!user || user.Status !== 'active' || user.DeletedAt) throw new UnauthorizedError('Sesión no válida', 'TOKEN_INVALID');
    },

    /** Respuesta idéntica exista o no el correo. */
    async forgotPassword(email: string, context: RequestContext = {}): Promise<void> {
      const user = await prisma.iamUser.findUnique({ where: { EmailNormalized: normalizeEmail(email) } });
      if (!user || user.Status === 'suspended' || user.DeletedAt) return;
      const token = await createOneTimeToken(user.Id, 'reset_password', RESET_TOKEN_TTL_MS);
      await audit('password_reset_requested', user.Id, context);
      deliver({ to: user.Email, subject: 'Restablece tu contraseña', text: `Restablece tu contraseña (caduca en 1 hora): ${link('reset-password', token)}` });
    },

    async resetPassword(token: string, password: string, context: RequestContext = {}): Promise<void> {
      const hash = sha256Hex(token);
      const pending = await prisma.iamToken.findFirst({ where: { TokenHash: hash, Purpose: 'reset_password', ConsumedAt: null, ExpiresAt: { gt: now() } }, include: { User: true } });
      if (!pending) throw new BadRequestError('El enlace no es válido o ha caducado', 'TOKEN_INVALID');
      const problem = await weakness(password, pending.User.EmailNormalized);
      if (problem) throw new BadRequestError(problem, 'WEAK_PASSWORD');
      const row = await consumeOneTimeToken(token, 'reset_password');
      await prisma.iamUser.update({ where: { Id: row.UserId }, data: { PasswordHash: await hashPassword(password), Status: pending.User.Status === 'pending' ? 'active' : pending.User.Status, EmailVerifiedAt: pending.User.EmailVerifiedAt ?? now() } });
      await revokeAllSessions(row.UserId, 'password_reset');
      await audit('password_reset', row.UserId, context);
    },

    /** Cambio de contraseña conociendo la actual: cierra el resto de sesiones. */
    async changePassword(userId: string, current: string, next: string, context: RequestContext = {}): Promise<void> {
      await reauthenticate(prisma, userId, current, now(), 'La contraseña actual no es correcta', 'INVALID_CREDENTIALS');
      const user = await prisma.iamUser.findUniqueOrThrow({ where: { Id: userId } });
      const problem = await weakness(next, user.EmailNormalized);
      if (problem) throw new BadRequestError(problem, 'WEAK_PASSWORD');
      if (next === current) throw new ConflictError('La nueva contraseña debe ser distinta', 'SAME_PASSWORD');
      await prisma.iamUser.update({ where: { Id: userId }, data: { PasswordHash: await hashPassword(next) } });
      await revokeAllSessions(userId, 'password_changed');
      await audit('password_changed', userId, context);
    },
  };
}

export type IamService = ReturnType<typeof createIamService>;
