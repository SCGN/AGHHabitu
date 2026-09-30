import { archivedCounts } from '../../shared/kanban-links';
import { prisma } from '../../shared/database/prisma';
import { NotFoundError } from '../../shared/errors/custom-errors';
import { z } from 'zod';
import { createWinSchema, updateWinSchema, listWinsSchema } from './wins.validation';

type CreateInput = z.infer<typeof createWinSchema>;
type UpdateInput = z.infer<typeof updateWinSchema>;
type ListQuery = z.infer<typeof listWinsSchema>;

export class WinService {
  public static async list(orgId: string, query: ListQuery) {
    const where: any = { OrgId: orgId };
    if (query.areaId) where.AreaId = query.areaId;

    const skip = (query.page - 1) * query.limit;

    const [wins, total] = await Promise.all([
      prisma.win.findMany({
        where,
        include: {
          Area: { select: { Id: true, Name: true, Color: true, Icon: true } },
        },
        orderBy: { CompletedAt: 'desc' },
        skip,
        take: query.limit,
      }),
      prisma.win.count({ where }),
    ]);

    return { wins, total, page: query.page, limit: query.limit };
  }

  public static async create(orgId: string, input: CreateInput) {
    if (input.areaId) {
      const area = await prisma.area.findFirst({ where: { Id: input.areaId, OrgId: orgId, DeletedAt: null } });
      if (!area) throw new NotFoundError('Área no encontrada');
    }

    return prisma.win.create({
      data: {
        OrgId: orgId,
        CardId: input.cardId,
        CardTitle: input.cardTitle,
        AreaId: input.areaId,
        GoalId: input.goalId,
        ReflectionNote: input.reflectionNote,
        CompletedAt: input.completedAt ? new Date(input.completedAt) : new Date(),
      },
      include: {
        Area: { select: { Id: true, Name: true, Color: true, Icon: true } },
      },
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

  public static async update(orgId: string, winId: string, input: UpdateInput) {
    const win = await prisma.win.findFirst({ where: { Id: winId, OrgId: orgId } });
    if (!win) throw new NotFoundError('Win no encontrado');

    const data: any = {};
    if (input.reflectionNote !== undefined) data.ReflectionNote = input.reflectionNote;
    if (input.areaId !== undefined) data.AreaId = input.areaId;

    return prisma.win.update({
      where: { Id: winId },
      data,
      include: { Area: { select: { Id: true, Name: true, Color: true, Icon: true } } },
    });
  }

  public static async delete(orgId: string, winId: string) {
    const win = await prisma.win.findFirst({ where: { Id: winId, OrgId: orgId } });
    if (!win) throw new NotFoundError('Win no encontrado');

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
