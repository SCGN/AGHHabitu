import type { Db as Database } from '../../shared/prisma';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from '../../platform/errors';
import { consoleMailer, normalizeEmail, type Mailer } from './mailer';
import { reauthenticate as confirmPassword } from './reauth';
import { newOpaqueToken, sha256Hex } from './tokens';

type Db = Pick<Database, 'iamUser' | 'iamAccount' | 'iamAccountMember' | 'iamAccountInvitation' | 'iamUserPreference' | 'iamEvent' | 'iamSession' | '$transaction'>;

export const THEMES = ['system', 'light', 'dark', 'dracula', 'nord', 'catppuccin-mocha', 'catppuccin-latte', 'tokyo-night', 'gruvbox-dark', 'gruvbox-light', 'one-dark', 'solarized-dark', 'solarized-light'] as const;
export const UI_SCALES = ['compact', 'normal', 'large', 'xlarge'] as const;
export const NAV_POSITIONS = ['left', 'right'] as const;
export const LOCALES = ['es', 'en', 'fr', 'ca', 'gl', 'eu'] as const;
export const MEMBER_ROLES = ['admin', 'user', 'viewer'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export interface Preferences {
  locale: string | null;
  theme: string | null;
  uiScale: string | null;
  navPosition: string | null;
}

export interface AccountsDeps {
  prisma: Db;
  mailer?: Mailer;
  appUrl: string;
  now?: () => Date;
}

const INVITATION_TTL_MS = 7 * 24 * 3_600_000;

export function createAccountsService(deps: AccountsDeps) {
  const { prisma } = deps;
  const mailer = deps.mailer ?? consoleMailer;
  const now = deps.now ?? (() => new Date());

  /** La autoridad es la base de datos: cada operación reconsulta la membresía (revocar surte efecto inmediato). */
  async function membershipOf(accountId: string, userId: string) {
    const member = await prisma.iamAccountMember.findUnique({ where: { AccountId_UserId: { AccountId: accountId, UserId: userId } }, include: { Account: true, User: true } });
    if (!member || member.RemovedAt || member.Account.Status !== 'active' || member.User.Status !== 'active') throw new ForbiddenError('No perteneces a esta cuenta', 'NOT_A_MEMBER');
    return member;
  }
  async function requireAdmin(accountId: string, userId: string) {
    const member = await membershipOf(accountId, userId);
    if (member.Role !== 'admin') throw new ForbiddenError('Solo un administrador de la cuenta puede hacerlo', 'ADMIN_REQUIRED');
    return member;
  }
  /** Gestionar roles o miembros exige la contraseña (reautenticación). */
  async function reauthenticate(userId: string, password: string): Promise<void> {
    await confirmPassword(prisma, userId, password, now());
  }
  const audit = (type: string, userId: string, metadata: Record<string, string>) => prisma.iamEvent.create({ data: { UserId: userId, EventType: type, Metadata: metadata } });
  const adminCount = (accountId: string) => prisma.iamAccountMember.count({ where: { AccountId: accountId, Role: 'admin', RemovedAt: null } });

  return {
    async getPreferences(userId: string): Promise<Preferences> {
      const row = await prisma.iamUserPreference.findUnique({ where: { UserId: userId } });
      return { locale: row?.Locale ?? null, theme: row?.Theme ?? null, uiScale: row?.UiScale ?? null, navPosition: row?.NavPosition ?? null };
    },

    async updatePreferences(userId: string, input: Partial<Preferences>): Promise<Preferences> {
      const data = {
        ...(input.locale !== undefined ? { Locale: input.locale } : {}),
        ...(input.theme !== undefined ? { Theme: input.theme } : {}),
        ...(input.uiScale !== undefined ? { UiScale: input.uiScale } : {}),
        ...(input.navPosition !== undefined ? { NavPosition: input.navPosition } : {}),
      };
      await prisma.iamUserPreference.upsert({ where: { UserId: userId }, create: { UserId: userId, ...data }, update: data });
      return this.getPreferences(userId);
    },

    async updateProfile(userId: string, displayName: string): Promise<void> {
      await prisma.iamUser.update({ where: { Id: userId }, data: { DisplayName: displayName.trim() } });
    },

    async listMembers(accountId: string, actorId: string) {
      await membershipOf(accountId, actorId);
      const rows = await prisma.iamAccountMember.findMany({ where: { AccountId: accountId, RemovedAt: null }, include: { User: true, Account: true }, orderBy: { JoinedAt: 'asc' } });
      return rows.map((m) => ({ userId: m.UserId, email: m.User.Email, displayName: m.User.DisplayName, role: m.Role, isTitular: m.Account.CreatedBy === m.UserId, joinedAt: m.JoinedAt }));
    },

    async changeRole(accountId: string, actorId: string, targetUserId: string, role: MemberRole, password: string): Promise<void> {
      const actor = await requireAdmin(accountId, actorId);
      await reauthenticate(actorId, password);
      if (targetUserId === actorId) throw new ForbiddenError('Nadie se cambia el rol a sí mismo', 'SELF_ROLE_CHANGE');
      const target = await prisma.iamAccountMember.findUnique({ where: { AccountId_UserId: { AccountId: accountId, UserId: targetUserId } } });
      if (!target || target.RemovedAt) throw new NotFoundError('Miembro no encontrado');
      if (actor.Account.CreatedBy === targetUserId) throw new ForbiddenError('El titular de la cuenta es intocable', 'TITULAR_PROTECTED');
      if (target.Role === 'admin' && role !== 'admin' && (await adminCount(accountId)) <= 1) throw new ConflictError('No se puede quitar al último administrador', 'LAST_ADMIN');
      await prisma.iamAccountMember.update({ where: { AccountId_UserId: { AccountId: accountId, UserId: targetUserId } }, data: { Role: role } });
      await audit('member_role_changed', actorId, { accountId, targetUserId, role });
    },

    async removeMember(accountId: string, actorId: string, targetUserId: string, password: string): Promise<void> {
      const actor = await requireAdmin(accountId, actorId);
      await reauthenticate(actorId, password);
      if (actor.Account.CreatedBy === targetUserId) throw new ForbiddenError('El titular de la cuenta es intocable', 'TITULAR_PROTECTED');
      const target = await prisma.iamAccountMember.findUnique({ where: { AccountId_UserId: { AccountId: accountId, UserId: targetUserId } } });
      if (!target || target.RemovedAt) throw new NotFoundError('Miembro no encontrado');
      if (target.Role === 'admin' && (await adminCount(accountId)) <= 1) throw new ConflictError('No se puede quitar al último administrador', 'LAST_ADMIN');
      await prisma.iamAccountMember.update({ where: { AccountId_UserId: { AccountId: accountId, UserId: targetUserId } }, data: { RemovedAt: now(), IsPrimary: false } });
      await prisma.iamSession.updateMany({ where: { UserId: targetUserId, ActiveAccountId: accountId, RevokedAt: null }, data: { RevokedAt: now(), RevokedReason: 'removed_from_account' } });
      await audit('member_removed', actorId, { accountId, targetUserId });
    },

    /** Toda invitación concede `viewer`; el administrador cambia el rol después. */
    async invite(accountId: string, actorId: string, email: string): Promise<void> {
      const actor = await requireAdmin(accountId, actorId);
      const emailNormalized = normalizeEmail(email);
      const existing = await prisma.iamAccountMember.findFirst({ where: { AccountId: accountId, RemovedAt: null, User: { EmailNormalized: emailNormalized } } });
      if (existing) throw new ConflictError('Esa persona ya es miembro de la cuenta', 'ALREADY_MEMBER');
      await prisma.iamAccountInvitation.updateMany({ where: { AccountId: accountId, EmailNormalized: emailNormalized, ConsumedAt: null, RevokedAt: null }, data: { RevokedAt: now() } });
      const token = newOpaqueToken();
      await prisma.iamAccountInvitation.create({
        data: { AccountId: accountId, InvitedBy: actorId, EmailNormalized: emailNormalized, TokenHash: sha256Hex(token), ExpiresAt: new Date(now().getTime() + INVITATION_TTL_MS) },
      });
      await audit('member_invited', actorId, { accountId });
      await mailer.send({
        to: email.trim(),
        subject: `Invitación a ${actor.Account.Name}`,
        text: `${actor.User.DisplayName || actor.User.Email} te invita a su cuenta (solo lectura). Acepta aquí: ${deps.appUrl.replace(/\/$/, '')}/accept-invitation?token=${encodeURIComponent(token)}`,
      });
    },

    async listInvitations(accountId: string, actorId: string) {
      await requireAdmin(accountId, actorId);
      const rows = await prisma.iamAccountInvitation.findMany({ where: { AccountId: accountId, ConsumedAt: null, RevokedAt: null, ExpiresAt: { gt: now() } }, orderBy: { CreatedAt: 'desc' } });
      return rows.map((r) => ({ id: r.Id, email: r.EmailNormalized, role: r.Role, expiresAt: r.ExpiresAt }));
    },

    async revokeInvitation(accountId: string, actorId: string, invitationId: string): Promise<void> {
      await requireAdmin(accountId, actorId);
      const { count } = await prisma.iamAccountInvitation.updateMany({ where: { Id: invitationId, AccountId: accountId, ConsumedAt: null, RevokedAt: null }, data: { RevokedAt: now() } });
      if (count !== 1) throw new NotFoundError('Invitación no encontrada');
    },

    /** Solo quien tiene el correo invitado puede aceptarla, y entra como `viewer`. */
    async acceptInvitation(userId: string, token: string): Promise<{ accountId: string }> {
      const user = await prisma.iamUser.findUniqueOrThrow({ where: { Id: userId } });
      const invitation = await prisma.iamAccountInvitation.findUnique({ where: { TokenHash: sha256Hex(token) } });
      if (!invitation || invitation.ConsumedAt || invitation.RevokedAt || invitation.ExpiresAt <= now() || invitation.EmailNormalized !== user.EmailNormalized) {
        throw new BadRequestError('La invitación no es válida o ha caducado', 'INVITATION_INVALID');
      }
      const { count } = await prisma.iamAccountInvitation.updateMany({ where: { Id: invitation.Id, ConsumedAt: null }, data: { ConsumedAt: now() } });
      if (count !== 1) throw new BadRequestError('La invitación no es válida o ha caducado', 'INVITATION_INVALID');
      const current = await prisma.iamAccountMember.findUnique({ where: { AccountId_UserId: { AccountId: invitation.AccountId, UserId: userId } } });
      // Quien ya es miembro activo conserva su rol: una invitación nunca degrada a un administrador ni a un usuario.
      if (!current || current.RemovedAt) {
        await prisma.iamAccountMember.upsert({
          where: { AccountId_UserId: { AccountId: invitation.AccountId, UserId: userId } },
          create: { AccountId: invitation.AccountId, UserId: userId, Role: 'viewer', InvitedBy: invitation.InvitedBy },
          update: { Role: 'viewer', RemovedAt: null, InvitedBy: invitation.InvitedBy },
        });
      }
      await audit('invitation_accepted', userId, { accountId: invitation.AccountId });
      return { accountId: invitation.AccountId };
    },

    /** Salir de una cuenta ajena. No pueden el titular ni el último administrador. */
    async leaveAccount(accountId: string, userId: string): Promise<void> {
      const member = await membershipOf(accountId, userId);
      if (member.Account.CreatedBy === userId) throw new ForbiddenError('El titular no puede salir de su propia cuenta', 'TITULAR_PROTECTED');
      if (member.Role === 'admin' && (await adminCount(accountId)) <= 1) throw new ConflictError('No se puede quitar al último administrador', 'LAST_ADMIN');
      await prisma.iamAccountMember.update({ where: { AccountId_UserId: { AccountId: accountId, UserId: userId } }, data: { RemovedAt: now(), IsPrimary: false } });
      await prisma.iamSession.updateMany({ where: { UserId: userId, ActiveAccountId: accountId, RevokedAt: null }, data: { RevokedAt: now(), RevokedReason: 'left_account' } });
      await audit('member_left', userId, { accountId });
    },

    async renameAccount(accountId: string, actorId: string, name: string): Promise<void> {
      await requireAdmin(accountId, actorId);
      await prisma.iamAccount.update({ where: { Id: accountId }, data: { Name: name.trim() } });
    },
  };
}

export type AccountsService = ReturnType<typeof createAccountsService>;
