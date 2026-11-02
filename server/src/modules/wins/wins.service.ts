import { archivedCounts } from '../../shared/kanban-links';
import { prisma } from '../../shared/database/prisma';
import { NotFoundError } from '../../shared/errors/custom-errors';
import type { Actor } from '../../shared/actor';
import { areaRef, assertProjectAction, assertVisible, filterVisible } from '../../shared/resource-access';
import { z } from 'zod';
import { createWinSchema, updateWinSchema, listWinsSchema } from './wins.validation';

type CreateInput = z.infer<typeof createWinSchema>;
type UpdateInput = z.infer<typeof updateWinSchema>;
type ListQuery = z.infer<typeof listWinsSchema>;

const AREA_FIELDS = { select: { Id: true, Name: true, Color: true, Icon: true } } as const;

export class WinService {
  /** Un área solo puede enlazarse a un logro si es de la organización y el usuario puede verla (404 igual en ambos casos). */
  private static async requireArea(actor: Actor, areaId: string) {
    const area = await prisma.area.findFirst({ where: { Id: areaId, OrgId: actor.orgId, DeletedAt: null } });
    if (!area) throw new NotFoundError('Área no encontrada');
    await assertVisible(actor, [areaRef(area.Id)], 'Área no encontrada');
  }

  /** Logro propio; los automáticos o heredados (sin dueño) solo los modifican los administradores. */
  private static async requireOwnWin(actor: Actor, winId: string) {
    const win = await prisma.win.findFirst({ where: { Id: winId, OrgId: actor.orgId } });
    const mine = win && (win.UserId === actor.userId || (win.UserId === null && actor.isAdmin));
    if (!win || !mine) throw new NotFoundError('Win no encontrado');
    return win;
  }

  public static async list(actor: Actor, query: ListQuery) {
    const where: any = { OrgId: actor.orgId, OR: [{ UserId: actor.userId }, { UserId: null }] };
    if (query.areaId) where.AreaId = query.areaId;
    if (!actor.isAdmin) {
      const areas = await prisma.area.findMany({ where: { OrgId: actor.orgId }, select: { Id: true } });
      const visible = await filterVisible(actor, areas, (a) => [areaRef(a.Id)]);
      where.AND = [{ OR: [{ AreaId: null }, { AreaId: { in: visible.map((a) => a.Id) } }] }];
    }

    const skip = (query.page - 1) * query.limit;

    const [wins, total] = await Promise.all([
      prisma.win.findMany({
        where,
        include: { Area: AREA_FIELDS },
        orderBy: { CompletedAt: 'desc' },
        skip,
        take: query.limit,
      }),
      prisma.win.count({ where }),
    ]);

    return { wins, total, page: query.page, limit: query.limit };
  }

  public static async create(actor: Actor, input: CreateInput) {
    if (input.areaId) await this.requireArea(actor, input.areaId);
    if (input.goalId) {
      const goal = await prisma.goal.findFirst({ where: { Id: input.goalId, OrgId: actor.orgId, DeletedAt: null } });
      if (!goal) throw new NotFoundError('Objetivo no encontrado');
      await assertVisible(actor, [areaRef(goal.AreaId)], 'Objetivo no encontrado');
      if (goal.ProjectId) await assertProjectAction(actor, goal.ProjectId, 'create');
    }

    return prisma.win.create({
      data: {
        OrgId: actor.orgId,
        UserId: actor.userId,
        CardId: input.cardId,
        CardTitle: input.cardTitle,
        AreaId: input.areaId,
        GoalId: input.goalId,
        ReflectionNote: input.reflectionNote,
        CompletedAt: input.completedAt ? new Date(input.completedAt) : new Date(),
      },
      include: { Area: AREA_FIELDS },
    });
  }

  /**
   * Kanban → Habitu: una tarjeta llegó a la columna final. Registra el logro en el área a la que pertenece su proyecto.
   * Idempotente: una tarjeta genera como mucho un logro automático (la entrega de eventos es "al menos una vez").
   */
  public static async recordCardCompletion(orgId: string, card: { cardId: string; title: string; projectId?: string; completedAt?: string | null }) {
    const existing = await prisma.win.findFirst({ where: { OrgId: orgId, CardId: card.cardId } });
    if (existing) return existing;

    const link = card.projectId ? await prisma.areaProject.findUnique({ where: { ProjectId: card.projectId }, include: { Area: true } }) : null;
    const area = link && link.Area.OrgId === orgId && !link.Area.DeletedAt ? link.Area : null;
    return prisma.win.create({
      data: { OrgId: orgId, CardId: card.cardId, CardTitle: card.title, AreaId: area?.Id ?? null, CompletedAt: card.completedAt ? new Date(card.completedAt) : new Date() },
    });
  }

  public static async update(actor: Actor, winId: string, input: UpdateInput) {
    await this.requireOwnWin(actor, winId);
    if (input.areaId) await this.requireArea(actor, input.areaId);

    const data: any = {};
    if (input.reflectionNote !== undefined) data.ReflectionNote = input.reflectionNote;
    if (input.areaId !== undefined) data.AreaId = input.areaId;

    return prisma.win.update({
      where: { Id: winId },
      data,
      include: { Area: AREA_FIELDS },
    });
  }

  public static async delete(actor: Actor, winId: string) {
    const orgId = actor.orgId;
    const win = await this.requireOwnWin(actor, winId);
    if (win.GoalId) {
      const linked = await prisma.goal.findFirst({ where: { Id: win.GoalId, OrgId: orgId }, select: { ProjectId: true } });
      if (linked?.ProjectId) await assertProjectAction(actor, linked.ProjectId, 'delete');
    }

    if (!win.GoalId) {
      return prisma.win.delete({ where: { Id: winId } });
    }

    // Las tarjetas son de Kanban: el recuento se consulta ANTES de la transacción (no puede ir dentro).
    const archivedCount = (await archivedCounts(orgId, [win.GoalId])).get(win.GoalId) ?? 0;

    return prisma.$transaction(async (tx) => {
      const deleted = await tx.win.delete({ where: { Id: winId } });

      const goal = await tx.goal.findFirst({ where: { Id: win.GoalId!, OrgId: orgId } });
      if (goal) {
        let progress = goal.Progress;
        if (goal.ProgressMode === 'automatic' && goal.PointsTarget) {
          progress = Math.min(100, Math.round((archivedCount / goal.PointsTarget) * 100));
        } else if (goal.ProgressMode === 'manual') {
          progress = 0;
        }

        await tx.goal.update({
          where: { Id: goal.Id },
          data: { Status: 'activo', CompletedAt: null, Progress: progress },
        });
      }

      return deleted;
    });
  }
}
