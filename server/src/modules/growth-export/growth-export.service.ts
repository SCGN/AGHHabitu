import { prisma } from '../../shared/database/prisma';
import type { Actor } from '../../shared/actor';
import { areaRef, filterVisible, goalRef, projectRef } from '../../shared/resource-access';

export class GrowthExportService {
  /**
   * Exporta solo lo que el solicitante puede ver: sus propios hábitos, check-ins y diario, y las áreas/objetivos que su ACL permite.
   * Los administradores reciben además los datos heredados sin dueño (user_id NULL), nunca los personales de otros usuarios.
   */
  public static async exportFor(actor: Actor) {
    const owner = actor.isAdmin ? [{ UserId: actor.userId }, { UserId: null }] : [{ UserId: actor.userId }];
    const [allAreas, allGoals, wins, habits, journalEntries] = await Promise.all([
      prisma.area.findMany({ where: { OrgId: actor.orgId, DeletedAt: null } }),
      prisma.goal.findMany({ where: { OrgId: actor.orgId, DeletedAt: null }, include: { KeyResults: true } }),
      prisma.win.findMany({ where: { OrgId: actor.orgId, OR: [{ UserId: actor.userId }, { UserId: null }] } }),
      prisma.habit.findMany({ where: { OrgId: actor.orgId, DeletedAt: null, OR: owner }, include: { Checkins: true } }),
      prisma.journalEntry.findMany({ where: { OrgId: actor.orgId, DeletedAt: null, OR: owner } }),
    ]);

    const areas = await filterVisible(actor, allAreas, (a) => [areaRef(a.Id)]);
    const goals = await filterVisible(actor, allGoals, (g) => [areaRef(g.AreaId), goalRef(g.Id), ...(g.ProjectId ? [projectRef(g.ProjectId)] : [])]);
    const visibleAreas = new Set(areas.map((a) => a.Id));

    return {
      exportedAt: new Date().toISOString(),
      version: 1,
      areas,
      goals,
      wins: wins.filter((w) => !w.AreaId || visibleAreas.has(w.AreaId)),
      habits,
      journalEntries,
    };
  }
}
