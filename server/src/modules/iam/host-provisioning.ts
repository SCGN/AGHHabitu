import type { EventHandler } from '../../platform';
import {
  EVENT_TYPES,
  memberRemovedSchema,
  memberUpsertedSchema,
  organizationPurgedSchema,
  organizationUpsertedSchema,
  userPurgedSchema,
} from '../../platform/contracts';
import { prisma } from '../../shared/prisma';
import { accountRoleOf } from './host-handoff.service';
import { privacyService } from './privacy.service';

/**
 * Aprovisionamiento desde GradualHQ (el host manda): organización, miembros y usuarios llegan por el bus de eventos. Las cuentas se
 * crean al primer traspaso de sesión, así que un evento sobre algo que aún no existe aquí no hace nada. Todos son idempotentes.
 */
export const provisioningHandlers: Record<string, EventHandler> = {
  [EVENT_TYPES.organizationUpserted]: async (event) => {
    const org = organizationUpsertedSchema.parse(event.payload);
    await prisma.iamAccount.updateMany({ where: { Id: org.orgId }, data: { Name: org.name.slice(0, 120) } });
  },

  [EVENT_TYPES.organizationPurged]: async (event) => {
    const { orgId } = organizationPurgedSchema.parse(event.payload);
    await prisma.iamAccount.updateMany({ where: { Id: orgId, Status: { not: 'trashed' } }, data: { Status: 'trashed', TrashReason: 'user_deleted', TrashedAt: new Date() } });
  },

  [EVENT_TYPES.memberUpserted]: async (event) => {
    const member = memberUpsertedSchema.parse(event.payload);
    const [account, user] = await Promise.all([prisma.iamAccount.findUnique({ where: { Id: member.orgId } }), prisma.iamUser.findUnique({ where: { Id: member.userId } })]);
    if (!account || !user) return;
    const role = accountRoleOf(member.role);
    await prisma.iamAccountMember.upsert({
      where: { AccountId_UserId: { AccountId: member.orgId, UserId: member.userId } },
      create: { AccountId: member.orgId, UserId: member.userId, Role: role },
      update: { Role: role, RemovedAt: null },
    });
  },

  [EVENT_TYPES.memberRemoved]: async (event) => {
    const { orgId, userId } = memberRemovedSchema.parse(event.payload);
    await prisma.iamAccountMember.updateMany({ where: { AccountId: orgId, UserId: userId, RemovedAt: null }, data: { RemovedAt: new Date() } });
  },

  [EVENT_TYPES.userPurged]: async (event) => {
    await privacyService().purgeNow(userPurgedSchema.parse(event.payload).userId);
  },
};
