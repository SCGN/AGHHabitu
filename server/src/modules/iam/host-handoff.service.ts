import type { Db as Database } from '../../shared/prisma';
import { AppError, BadRequestError, ForbiddenError, ServiceUnavailableError, UnauthorizedError } from '../../platform/errors';
import { HostCallError } from '../../platform/host-client';
import type { HandoffRedeemResponse } from '../../platform/contracts/auth';
import { normalizeEmail } from './mailer';
import type { RequestContext, SessionTokens } from './iam.service';

type Db = Pick<Database, 'iamUser' | 'iamAccount' | 'iamAccountMember' | 'iamUserIdentity' | 'iamUserPreference' | '$transaction'>;

export const HOST_PROVIDER = 'gradualhq';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface HostHandoffDeps {
  prisma: Db;
  /** Canje del código en el host (ruta firmada con el secreto de esta app). */
  redeem: (code: string) => Promise<HandoffRedeemResponse>;
  /** Abre la sesión propia (refresh en cookie) de un usuario ya identificado por el host. */
  startSession: (userId: string, remember: boolean, context: RequestContext, options: { method: string; accountId: string }) => Promise<SessionTokens>;
  now?: () => Date;
}

/**
 * Solo el host puede decir que un código no vale (`HANDOFF_INVALID`). Una firma rechazada (secreto de la app mal) o una URL del host
 * equivocada no son «enlace caducado»: se informan como fallo de conexión y se registran para quien opera el despliegue.
 */
function hostFailure(error: unknown): AppError {
  const status = error instanceof HostCallError ? error.status : undefined;
  const code = error instanceof HostCallError ? error.code : undefined;
  if (code === 'HANDOFF_INVALID') return new UnauthorizedError('El enlace de acceso desde GradualHQ ha caducado o ya se usó. Vuelve a abrir la aplicación desde GradualHQ.', 'HANDOFF_INVALID');
  const url = error instanceof HostCallError ? error.url : undefined;
  const cause = error instanceof Error ? error.message : String(error);
  console.warn(`[traspaso] el host no canjeó el código: estado=${status ?? 'sin respuesta'} código=${code ?? '-'} url=${url ?? '-'} causa=${cause}`);
  if (status === 403) return new ForbiddenError('GradualHQ no permite abrir esta aplicación para tu organización', code ?? 'HANDOFF_FORBIDDEN');
  if (status === 401) return new ServiceUnavailableError('GradualHQ ha rechazado la firma de esta aplicación (revisa GRADUALHQ_APP_SECRET)', 'HOST_REJECTED_APP');
  return new ServiceUnavailableError('No se pudo contactar con GradualHQ para abrir la sesión', 'HOST_UNAVAILABLE');
}

/** Rol de la organización del host → rol de la cuenta local. */
export const accountRoleOf = (hostRole: string): 'admin' | 'user' | 'viewer' => (['owner', 'admin'].includes(hostRole) ? 'admin' : hostRole === 'viewer' ? 'viewer' : 'user');

/**
 * «Manda el host»: el usuario y la organización del host son la identidad de referencia. La cuenta local reutiliza **los mismos ids**
 * (usuario = `sub`, cuenta = id de la organización) para que los permisos, proyectos y eventos del host apunten a las mismas filas.
 * Se vincula por identidad `gradualhq` y, la primera vez, por el correo (el host ya lo ha verificado). Si ese correo tiene una cuenta
 * local verificada con otro id se vincula a ella por identidad (conserva su id y sus datos; nunca se elimina). Si no está verificada, el host (que sí
 * verificó el correo) se adelanta: la cuenta se adopta con la contraseña anulada, así que quien la registró sin ser dueño del correo no
 * puede entrar. Si el host declara el correo sin verificar no se vincula ni se crea nada.
 */
export function createHostHandoffService(deps: HostHandoffDeps) {
  const { prisma } = deps;
  const now = deps.now ?? (() => new Date());

  async function redeem(code: string): Promise<HandoffRedeemResponse> {
    try {
      return await deps.redeem(code);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw hostFailure(error);
    }
  }

  async function resolveUser(claims: HandoffRedeemResponse): Promise<string> {
    const linked = await prisma.iamUserIdentity.findUnique({ where: { Provider_ProviderSubject: { Provider: HOST_PROVIDER, ProviderSubject: claims.sub } } });
    if (linked) return linked.UserId;

    if (claims.emailVerified === false) {
      throw new ForbiddenError('GradualHQ aún no ha verificado tu correo. Verifícalo allí para entrar en esta aplicación.', 'HANDOFF_EMAIL_UNVERIFIED');
    }
    const emailNormalized = normalizeEmail(claims.email);
    const existing = await prisma.iamUser.findUnique({ where: { EmailNormalized: emailNormalized } });
    if (existing) {
      if (!existing.EmailVerifiedAt) {
        await prisma.iamUser.update({ where: { Id: existing.Id }, data: { PasswordHash: null, EmailVerifiedAt: now(), Status: existing.Status === 'pending' ? 'active' : existing.Status } });
      }
      await prisma.iamUserIdentity.create({ data: { UserId: existing.Id, Provider: HOST_PROVIDER, ProviderSubject: claims.sub, EmailAtLink: claims.email } });
      return existing.Id;
    }
    if (!UUID.test(claims.sub)) throw new BadRequestError('Identificador de usuario del host no válido', 'HANDOFF_BAD_SUBJECT');
    const displayName = (claims.name?.trim() || claims.email.split('@')[0]!).slice(0, 100);
    await prisma.$transaction(async (tx) => {
      await tx.iamUser.create({
        data: { Id: claims.sub, Email: claims.email, EmailNormalized: emailNormalized, PasswordHash: null, DisplayName: displayName, Status: 'active', EmailVerifiedAt: now(), TermsAcceptedAt: now(), TermsVersion: '1' },
      });
      await tx.iamUserPreference.create({ data: { UserId: claims.sub, ...(claims.locale ? { Locale: claims.locale.slice(0, 5) } : {}) } });
      await tx.iamUserIdentity.create({ data: { UserId: claims.sub, Provider: HOST_PROVIDER, ProviderSubject: claims.sub, EmailAtLink: claims.email } });
    });
    return claims.sub;
  }

  /** La foto es la que el host emite en cada traspaso; un host anterior (sin el campo) no la borra. */
  async function syncAvatar(user: { Id: string; AvatarUrl: string | null }, claims: HandoffRedeemResponse): Promise<void> {
    if (claims.avatarUrl === undefined || claims.avatarUrl === user.AvatarUrl) return;
    await prisma.iamUser.update({ where: { Id: user.Id }, data: { AvatarUrl: claims.avatarUrl } });
  }

  /** La cuenta local es la organización del host (mismo id) y el usuario pertenece a ella con el rol equivalente. */
  async function ensureAccount(userId: string, claims: HandoffRedeemResponse): Promise<void> {
    if (!UUID.test(claims.org.id)) throw new BadRequestError('Identificador de organización del host no válido', 'HANDOFF_BAD_ORG');
    const role = accountRoleOf(claims.role);
    await prisma.$transaction(async (tx) => {
      const account = await tx.iamAccount.findUnique({ where: { Id: claims.org.id } });
      if (!account) await tx.iamAccount.create({ data: { Id: claims.org.id, Name: claims.org.name.slice(0, 120), CreatedBy: userId } });
      else if (account.Status !== 'active') throw new ForbiddenError('La cuenta de esta organización está suspendida', 'ACCOUNT_SUSPENDED');

      const member = await tx.iamAccountMember.findUnique({ where: { AccountId_UserId: { AccountId: claims.org.id, UserId: userId } } });
      const hasPrimary = (await tx.iamAccountMember.count({ where: { UserId: userId, RemovedAt: null, IsPrimary: true } })) > 0;
      if (!member) await tx.iamAccountMember.create({ data: { AccountId: claims.org.id, UserId: userId, Role: role, IsPrimary: !hasPrimary } });
      else await tx.iamAccountMember.update({ where: { AccountId_UserId: { AccountId: claims.org.id, UserId: userId } }, data: { Role: role, RemovedAt: null } });
    });
  }

  return {
    /** Canjea el código y abre la sesión; devuelve también los parámetros de lanzamiento que el host definió para esta app. */
    async login(input: { code: string; remember: boolean }, context: RequestContext): Promise<{ session: SessionTokens; params: Record<string, string>; orgId: string }> {
      const claims = await redeem(input.code);
      const userId = await resolveUser(claims);
      const user = await prisma.iamUser.findUniqueOrThrow({ where: { Id: userId } });
      if (user.Status !== 'active' || user.DeletedAt) throw new ForbiddenError('No se puede iniciar sesión con esta cuenta', 'USER_SUSPENDED');
      await syncAvatar(user, claims);
      await ensureAccount(userId, claims);
      const session = await deps.startSession(userId, input.remember, context, { method: 'gradualhq', accountId: claims.org.id });
      return { session, params: claims.params, orgId: claims.org.id };
    },
  };
}

export type HostHandoffService = ReturnType<typeof createHostHandoffService>;
