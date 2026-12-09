import {
  EVENT_TYPES,
  cardDeletedSchema,
  cardProgressChangedSchema,
  cardUpdatedSchema,
  projectPurgedSchema,
  projectUpsertedSchema,
  userUpdatedSchema,
} from '../platform/contracts';
import type { EventHandler } from '../platform';
import { provisioningHandlers } from '../modules/iam/host-provisioning';
import { WinService } from '../modules/wins/wins.service';
import { WeeklyActionService } from '../modules/weekly-actions/weekly-actions.service';
import { XpService } from '../modules/xp/xp.service';
import { prisma } from '../shared/prisma';
import { applyProjectSnapshot } from '../shared/projects';

export function progressPercent(archivedCount: number, pointsTarget: number | null): number {
  if (!pointsTarget || pointsTarget <= 0) return 0;
  return Math.min(100, Math.round((archivedCount / pointsTarget) * 100));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Eventos que esta app consume. Los manejadores son idempotentes (la entrega es "al menos una vez"). */
export const eventHandlers: Record<string, EventHandler> = {
  ...provisioningHandlers,

  [EVENT_TYPES.projectUpserted]: async (event) => {
    const project = projectUpsertedSchema.parse(event.payload);
    // Un evento no puede mutar la copia de otra organización: el orgId del payload debe coincidir con el del sobre.
    if (project.orgId && project.orgId !== event.orgId) return;
    await applyProjectSnapshot(project, event.orgId);
  },

  [EVENT_TYPES.projectPurged]: async (event) => {
    const { projectId } = projectPurgedSchema.parse(event.payload);
    // Acotado por la organización del evento. Si el manejador falla, el receptor libera el id y el host reintenta.
    await prisma.$transaction([
      prisma.areaProject.deleteMany({ where: { ProjectId: projectId, Area: { OrgId: event.orgId } } }),
      prisma.projectRef.deleteMany({ where: { Id: projectId, OrgId: event.orgId } }),
    ]);
  },

  [EVENT_TYPES.userUpdated]: async (event) => {
    const user = userUpdatedSchema.parse(event.payload);
    await prisma.appUser.updateMany({
      where: { Id: user.userId },
      data: { Email: user.email, ...(user.fullName ? { FullName: user.fullName } : {}), AvatarUrl: user.avatarUrl ?? null },
    });
    if (UUID.test(user.userId)) await prisma.iamUser.updateMany({ where: { Id: user.userId }, data: { AvatarUrl: user.avatarUrl ?? null } });
  },

  [EVENT_TYPES.cardProgressChanged]: async (event) => {
    const { goalId, archivedCount } = cardProgressChangedSchema.parse(event.payload);
    const goal = await prisma.goal.findFirst({ where: { Id: goalId, OrgId: event.orgId, DeletedAt: null } });
    if (!goal) return;

    await prisma.goal.update({ where: { Id: goalId }, data: { ArchivedCards: archivedCount } });
    if (goal.ProgressMode !== 'automatic') return;

    const percent = progressPercent(archivedCount, goal.PointsTarget);
    if (percent !== goal.Progress) await prisma.goal.update({ where: { Id: goalId }, data: { Progress: percent } });
    await XpService.creditMilestones(
      event.orgId,
      { Id: goal.Id, ProjectId: goal.ProjectId, AreaId: goal.AreaId, Type: goal.Type, XpMilestonesPaid: goal.XpMilestonesPaid },
      percent,
    );
  },

  [EVENT_TYPES.cardDeleted]: async (event) => {
    await WeeklyActionService.applyCardDeleted(event.orgId, cardDeletedSchema.parse(event.payload));
  },

  [EVENT_TYPES.cardUpdated]: async (event) => {
    const update = cardUpdatedSchema.parse(event.payload);
    await WeeklyActionService.applyCardUpdate(event.orgId, update);
    if (update.isDone === true && update.title) {
      await WinService.recordCardCompletion(event.orgId, { cardId: update.cardId, title: update.title, projectId: update.projectId, completedAt: update.completedAt });
    }
  },
};
