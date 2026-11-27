import type { Db as Database } from '../../shared/prisma';
import { ConflictError, ForbiddenError, UnauthorizedError } from '../../platform/errors';
import { reauthenticate } from './reauth';

type Db = Pick<Database, 'iamUser' | 'iamAccount' | 'iamAccountMember' | 'iamEvent' | 'iamSession' | 'iamUserPreference' | 'iamUserMfa' | '$transaction'>;

/** Plazo en el que una baja se puede deshacer iniciando sesión; pasado, los datos se borran de forma definitiva. */
export const DELETION_GRACE_DAYS = 14;
const DAY_MS = 24 * 3_600_000;

export interface PrivacyDeps {
  prisma: Db;
  now?: () => Date;
  /** Anonimiza la proyección del usuario en las tablas de contenido (autoría de páginas) al borrarlo. */
  anonymizeProjection?: (userId: string) => Promise<void>;
}

/** Derechos del usuario sobre sus datos (RGPD): ver su actividad, descargarlos y darse de baja. */
export function createPrivacyService(deps: PrivacyDeps) {
  const { prisma } = deps;
  const now = deps.now ?? (() => new Date());

  return {
    /** Últimos accesos y acciones de la cuenta; la IP nunca sale (solo existe su huella). */
    async activity(userId: string, limit = 50) {
      const rows = await prisma.iamEvent.findMany({ where: { UserId: userId }, orderBy: { CreatedAt: 'desc' }, take: Math.min(limit, 200) });
      return rows.map((e) => ({ type: e.EventType, at: e.CreatedAt, device: e.UserAgent ?? null }));
    },

    /** Copia de todos los datos personales de la cuenta de identidad, sin secretos (ni hash de contraseña ni tokens). */
    async exportData(userId: string) {
      const user = await prisma.iamUser.findUniqueOrThrow({
        where: { Id: userId },
        include: { Memberships: { include: { Account: true } }, Preferences: true, Sessions: { orderBy: { CreatedAt: 'desc' } }, Identities: true },
      });
      const [events, mfa] = await Promise.all([prisma.iamEvent.findMany({ where: { UserId: userId }, orderBy: { CreatedAt: 'asc' } }), prisma.iamUserMfa.findUnique({ where: { UserId: userId } })]);
      return {
        exportedAt: now().toISOString(),
        user: { id: user.Id, email: user.Email, displayName: user.DisplayName, isOwner: user.IsOwner, status: user.Status, emailVerifiedAt: user.EmailVerifiedAt, termsAcceptedAt: user.TermsAcceptedAt, termsVersion: user.TermsVersion, lastLoginAt: user.LastLoginAt, createdAt: user.CreatedAt },
        accounts: user.Memberships.map((m) => ({ id: m.AccountId, name: m.Account.Name, role: m.Role, isTitular: m.Account.CreatedBy === userId, joinedAt: m.JoinedAt, removedAt: m.RemovedAt })),
        preferences: user.Preferences && { locale: user.Preferences.Locale, theme: user.Preferences.Theme, uiScale: user.Preferences.UiScale, navPosition: user.Preferences.NavPosition },
        twoFactorEnabled: mfa?.EnabledAt != null,
        linkedProviders: user.Identities.map((i) => ({ provider: i.Provider, linkedAt: i.CreatedAt })),
        sessions: user.Sessions.map((s) => ({ createdAt: s.CreatedAt, lastUsedAt: s.LastUsedAt, revokedAt: s.RevokedAt, device: s.UserAgent })),
        activity: events.map((e) => ({ type: e.EventType, at: e.CreatedAt, device: e.UserAgent })),
      };
    },

    /**
     * Baja en dos fases: bloqueo recuperable (iniciar sesión dentro del plazo la deshace) y borrado físico después.
     * Una cuenta con más miembros, o la pertenencia a cuentas ajenas, impiden la baja: no se deja a nadie sin su cuenta.
     */
    async requestDeletion(userId: string, password: string): Promise<{ purgeAfter: Date }> {
      await reauthenticate(prisma, userId, password, now());
      const user = await prisma.iamUser.findUniqueOrThrow({ where: { Id: userId } });
      if (user.IsOwner) throw new ForbiddenError('El Owner no puede darse de baja: transfiere antes el rol', 'OWNER_PROTECTED');

      const memberships = await prisma.iamAccountMember.findMany({ where: { UserId: userId, RemovedAt: null }, include: { Account: true } });
      if (memberships.some((m) => m.Account.CreatedBy !== userId)) throw new ConflictError('Sal primero de las cuentas de otras personas', 'LEAVE_OTHER_ACCOUNTS');
      for (const m of memberships) {
        const others = await prisma.iamAccountMember.count({ where: { AccountId: m.AccountId, UserId: { not: userId }, RemovedAt: null } });
        if (others > 0) throw new ConflictError('Tu cuenta tiene más miembros: quítalos antes de darte de baja', 'ACCOUNT_HAS_MEMBERS');
      }

      const at = now();
      await prisma.$transaction(async (tx) => {
        await tx.iamAccount.updateMany({ where: { CreatedBy: userId, Status: { not: 'trashed' } }, data: { Status: 'trashed', TrashReason: 'user_deleted', TrashedAt: at } });
        await tx.iamUser.update({ where: { Id: userId }, data: { DeletedAt: at } });
        await tx.iamSession.updateMany({ where: { UserId: userId, RevokedAt: null }, data: { RevokedAt: at, RevokedReason: 'user_deleted' } });
        await tx.iamEvent.create({ data: { UserId: userId, EventType: 'user_deletion_requested', CreatedAt: at } });
      });
      return { purgeAfter: new Date(at.getTime() + DELETION_GRACE_DAYS * DAY_MS) };
    },

    /**
     * Borrado inmediato por orden del host (RGPD): sin plazo de gracia. Las cuentas que creó pasan a otro miembro activo o, si no hay
     * ninguno, se eliminan con sus datos; después se borra el usuario y se anonimiza su rastro en esta app.
     */
    async purgeNow(userId: string): Promise<void> {
      if (!(await prisma.iamUser.findUnique({ where: { Id: userId }, select: { Id: true } }))) return;
      await prisma.$transaction(async (tx) => {
        for (const account of await tx.iamAccount.findMany({ where: { CreatedBy: userId }, select: { Id: true } })) {
          const heir = await tx.iamAccountMember.findFirst({ where: { AccountId: account.Id, UserId: { not: userId }, RemovedAt: null }, orderBy: { JoinedAt: 'asc' } });
          if (heir) await tx.iamAccount.update({ where: { Id: account.Id }, data: { CreatedBy: heir.UserId } });
          else await tx.iamAccount.delete({ where: { Id: account.Id } });
        }
        await tx.iamEvent.deleteMany({ where: { UserId: userId } });
        await tx.iamUser.delete({ where: { Id: userId } });
      });
      await deps.anonymizeProjection?.(userId);
    },

    /** Borrado físico de las bajas cuyo plazo venció. Devuelve cuántos usuarios se eliminaron. */
    async purgeExpired(): Promise<number> {
      const due = await prisma.iamUser.findMany({ where: { DeletedAt: { lte: new Date(now().getTime() - DELETION_GRACE_DAYS * DAY_MS) } }, select: { Id: true } });
      for (const { Id } of due) {
        await prisma.$transaction(async (tx) => {
          await tx.iamEvent.deleteMany({ where: { UserId: Id } });
          await tx.iamAccount.deleteMany({ where: { CreatedBy: Id, Status: 'trashed', TrashReason: 'user_deleted' } });
          await tx.iamUser.delete({ where: { Id } });
        });
        await deps.anonymizeProjection?.(Id);
      }
      return due.length;
    },
  };
}

export type PrivacyService = ReturnType<typeof createPrivacyService>;

let current: PrivacyService | null = null;
export const setPrivacyService = (service: PrivacyService): void => {
  current = service;
};
export const privacyService = (): PrivacyService => {
  if (!current) throw new Error('El servicio de privacidad no se ha inicializado (llama a buildApp primero)');
  return current;
};
