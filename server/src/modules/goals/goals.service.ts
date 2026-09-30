import { prisma } from '../../shared/database/prisma';
import { NotFoundError, BadRequestError } from '../../shared/errors/custom-errors';
import { z } from 'zod';
import {
  createGoalSchema,
  updateGoalSchema,
  listGoalsSchema,
  createKeyResultSchema,
  updateKeyResultSchema,
} from './goals.validation';
import { WinService } from '../wins/wins.service';
import { XpService } from '../xp/xp.service';
import { xpForGoalType } from '../xp/xp-rules';
import { services } from '../../shared/services';
import { archivedCounts, cardStates } from '../../shared/kanban-links';
import { requireProject } from '../../shared/projects';
import { EVENT_TYPES, type CardState } from '@gradualhq/contracts/schemas';

const GOAL_TYPE_LABELS: Record<string, string> = { anual: 'anual', trimestral_90d: '90 días', semanal: 'semanal' };

type CreateInput = z.infer<typeof createGoalSchema>;
type UpdateInput = z.infer<typeof updateGoalSchema>;
type ListQuery = z.infer<typeof listGoalsSchema>;
type CreateKeyResultInput = z.infer<typeof createKeyResultSchema>;
type UpdateKeyResultInput = z.infer<typeof updateKeyResultSchema>;

/** % de avance de una subtarea según su tarjeta: archivada = 100 %; si no, la posición de su columna en el tablero. */
function subtaskProgressPercent(cardId: string | null | undefined, fallbackDone: boolean, cards: Map<string, CardState>): number {
  if (!cardId) return fallbackDone ? 100 : 0;
  const card = cards.get(cardId);
  if (!card) return fallbackDone ? 100 : 0;
  if (card.isArchived) return 100;
  if (card.columnCount <= 1) return 0;
  return (card.columnIndex / (card.columnCount - 1)) * 100;
}

const goalInclude = {
  Area: { select: { Id: true, Name: true, Color: true, Icon: true } },
  Parent: { select: { Id: true, Title: true } },
  Children: {
    where: { DeletedAt: null },
    include: {
      Area: { select: { Id: true, Name: true, Color: true, Icon: true } },
    },
  },
  KeyResults: { orderBy: { Position: 'asc' as const } },
};

/** Habitu → Kanban: copia local del objetivo (título, color, estado, proyecto). Se entrega en segundo plano y nunca lanza. */
function publishGoal(orgId: string, goal: { Id: string; ProjectId: string | null; Title: string; Color: string | null; Status: string }): void {
  services().events.publishInBackground(EVENT_TYPES.goalUpserted, orgId, {
    goalId: goal.Id,
    projectId: goal.ProjectId,
    title: goal.Title,
    color: goal.Color,
    status: goal.Status,
  });
}

export class GoalService {
  /** Adjunta PointsEarned (modo automático), XpEarned, XpTotal y el % en vivo de cada subtarea, en pocas consultas por lote. */
  private static async attachComputedFields<
    T extends { Id: string; Type: string; StartDate: Date | null; EndDate: Date | null; Subtasks: unknown }
  >(orgId: string, goals: T[]): Promise<(T & { PointsEarned: number; XpEarned: number; XpTotal: number })[]> {
    if (goals.length === 0) return [];
    const ids = goals.map((g) => g.Id);
    const subtaskCardIds = Array.from(
      new Set(goals.flatMap((g) => ((g.Subtasks as any[]) || []).map((s) => s.cardId).filter(Boolean)))
    ) as string[];

    // Las tarjetas son de GradualHQ Kanban: se consultan por su ruta interna y, si no responde, se degrada a lo último conocido.
    const [pointsMap, xpMap, goalTypeXp, cards] = await Promise.all([
      archivedCounts(orgId, ids),
      XpService.xpEarnedForGoals(ids),
      XpService.goalTypeXpMap(orgId),
      cardStates(orgId, subtaskCardIds),
    ]);

    return goals.map((g) => {
      const subtasksWithProgress = ((g.Subtasks as any[]) || []).map((s) => {
        const percent = subtaskProgressPercent(s.cardId, !!s.isCompleted, cards);
        return { ...s, progressPercent: percent, isCompleted: percent >= 100 ? true : !!s.isCompleted };
      });
      return {
        ...g,
        PointsEarned: pointsMap.get(g.Id) ?? 0,
        XpEarned: xpMap.get(g.Id) ?? 0,
        XpTotal: xpForGoalType(g.Type, goalTypeXp),
        Subtasks: subtasksWithProgress,
      };
    });
  }

  public static async list(orgId: string, query: ListQuery) {
    const where: any = {
      OrgId: orgId,
      DeletedAt: null,
    };

    if (query.areaId) where.AreaId = query.areaId;
    if (query.projectId) where.ProjectId = query.projectId;
    if (query.tipo) where.Type = query.tipo;
    if (query.status) {
      where.Status = query.status;
    }
    if (query.priority) where.Priority = query.priority;

    const skip = (query.page - 1) * query.limit;

    const [goalsRaw, total] = await Promise.all([
      prisma.goal.findMany({
        where,
        include: goalInclude,
        orderBy: { CreatedAt: 'desc' },
        skip,
        take: query.limit,
      }),
      prisma.goal.count({ where }),
    ]);

    const goals = await this.attachComputedFields(orgId, goalsRaw);

    return { goals, total, page: query.page, limit: query.limit };
  }

  public static async getById(orgId: string, id: string) {
    const goal = await prisma.goal.findFirst({
      where: { Id: id, OrgId: orgId, DeletedAt: null },
      include: goalInclude,
    });

    if (!goal) {
      throw new NotFoundError('Objetivo no encontrado');
    }

    const [withComputed] = await this.attachComputedFields(orgId, [goal]);
    return withComputed;
  }

  public static async create(orgId: string, input: CreateInput) {
    const area = await prisma.area.findFirst({
      where: { Id: input.areaId, OrgId: orgId, DeletedAt: null },
    });
    if (!area) {
      throw new NotFoundError('Área de vida no encontrada');
    }

    if (input.projectId) {
      await requireProject(orgId, input.projectId);
    }

    if (input.parentId) {
      const parent = await prisma.goal.findFirst({
        where: { Id: input.parentId, OrgId: orgId, DeletedAt: null },
      });
      if (!parent) {
        throw new NotFoundError('Objetivo anual padre no encontrado');
      }
      if (parent.Type !== 'anual') {
        throw new BadRequestError('El objetivo padre debe ser de tipo anual');
      }
    }

    const goal = await prisma.goal.create({
      data: {
        OrgId: orgId,
        AreaId: input.areaId,
        ProjectId: input.projectId || null,
        ParentId: input.parentId || null,
        Title: input.title,
        Description: input.description || null,
        Type: input.type,
        Progress: input.progress ?? 0,
        ProgressMode: input.progressMode ?? 'manual',
        PointsTarget: input.pointsTarget ?? null,
        Priority: input.priority ?? 'medium',
        Color: input.color ?? null,
        StartDate: input.startDate ? new Date(input.startDate) : null,
        EndDate: input.endDate ? new Date(input.endDate) : null,
        Status: 'activo',
      },
      include: goalInclude,
    });
    publishGoal(orgId, goal);

    const [withComputed] = await this.attachComputedFields(orgId, [goal]);
    return withComputed;
  }

  public static async update(orgId: string, id: string, input: UpdateInput) {
    const goal = await prisma.goal.findFirst({
      where: { Id: id, OrgId: orgId, DeletedAt: null },
    });
    if (!goal) {
      throw new NotFoundError('Objetivo no encontrado');
    }

    if (input.areaId) {
      const area = await prisma.area.findFirst({
        where: { Id: input.areaId, OrgId: orgId, DeletedAt: null },
      });
      if (!area) throw new NotFoundError('Área de vida no encontrada');
    }

    if (input.projectId !== undefined) {
      if (input.projectId) {
        await requireProject(orgId, input.projectId);
      }
    }

    if (input.parentId !== undefined) {
      if (input.parentId) {
        if (input.parentId === id) {
          throw new BadRequestError('Un objetivo no puede ser padre de sí mismo');
        }
        const parent = await prisma.goal.findFirst({
          where: { Id: input.parentId, OrgId: orgId, DeletedAt: null },
        });
        if (!parent) throw new NotFoundError('Objetivo anual padre no encontrado');
        if (parent.Type !== 'anual') {
          throw new BadRequestError('El objetivo padre debe ser de tipo anual');
        }
      }
    }

    const data: any = {};
    if (input.title !== undefined) data.Title = input.title;
    if (input.description !== undefined) data.Description = input.description;
    if (input.type !== undefined) data.Type = input.type;
    if (input.areaId !== undefined) data.AreaId = input.areaId;
    if (input.projectId !== undefined) data.ProjectId = input.projectId;
    if (input.parentId !== undefined) data.ParentId = input.parentId;
    if (input.progress !== undefined) data.Progress = input.progress;
    if (input.startDate !== undefined) data.StartDate = input.startDate ? new Date(input.startDate) : null;
    if (input.endDate !== undefined) data.EndDate = input.endDate ? new Date(input.endDate) : null;
    if (input.subtasks !== undefined) data.Subtasks = input.subtasks;

    if (input.pointsTarget !== undefined) data.PointsTarget = input.pointsTarget;
    if (input.priority !== undefined) data.Priority = input.priority;
    if (input.color !== undefined) data.Color = input.color;
    if (input.progressMode !== undefined) {
      if (input.progressMode === 'automatic') {
        const resolvedTarget = input.pointsTarget ?? goal.PointsTarget;
        if (!resolvedTarget || resolvedTarget <= 0) {
          throw new BadRequestError('Indica una meta de puntos para activar el modo automático');
        }
        data.PointsTarget = resolvedTarget;
      }
      data.ProgressMode = input.progressMode;
    }

    if (input.status !== undefined) {
      data.Status = input.status;
      if (input.status === 'completado' && goal.Status !== 'completado') {
        data.CompletedAt = new Date();
        data.Progress = 100;

        const resolvedAreaId = input.areaId !== undefined ? input.areaId : goal.AreaId;
        let winAreaId: string | null = resolvedAreaId;
        if (resolvedAreaId) {
          const activeArea = await prisma.area.findFirst({ where: { Id: resolvedAreaId, OrgId: orgId, DeletedAt: null } });
          if (!activeArea) winAreaId = null;
        }

        await WinService.create(orgId, {
          areaId: winAreaId,
          goalId: goal.Id,
          cardTitle: `Objetivo completado: ${input.title || goal.Title}`,
          reflectionNote: `Completado el objetivo "${input.title || goal.Title}" de tipo ${GOAL_TYPE_LABELS[goal.Type] ?? goal.Type}.`,
        });

        await XpService.creditMilestones(
          orgId,
          {
            Id: goal.Id,
            ProjectId: input.projectId !== undefined ? input.projectId : goal.ProjectId,
            AreaId: resolvedAreaId,
            Type: input.type !== undefined ? input.type : goal.Type,
            XpMilestonesPaid: goal.XpMilestonesPaid,
          },
          100
        );
      } else if (input.status !== 'completado') {
        data.CompletedAt = null;
      }
    }

    const updated = await prisma.goal.update({
      where: { Id: id },
      data,
      include: goalInclude,
    });
    publishGoal(orgId, updated);

    const [withComputed] = await this.attachComputedFields(orgId, [updated]);
    return withComputed;
  }

  public static async delete(orgId: string, id: string) {
    const goal = await prisma.goal.findFirst({
      where: { Id: id, OrgId: orgId, DeletedAt: null },
    });
    if (!goal) {
      throw new NotFoundError('Objetivo no encontrado');
    }

    await prisma.goal.update({ where: { Id: id }, data: { DeletedAt: new Date() } });
    // Kanban suelta la referencia en sus tarjetas. Se entrega en segundo plano: no debe retrasar ni impedir el borrado.
    services().events.publishInBackground(EVENT_TYPES.goalDeleted, orgId, { goalId: id });

    return { success: true };
  }

  public static async addKeyResult(orgId: string, goalId: string, input: CreateKeyResultInput) {
    const goal = await prisma.goal.findFirst({ where: { Id: goalId, OrgId: orgId, DeletedAt: null } });
    if (!goal) throw new NotFoundError('Objetivo no encontrado');

    const maxPos = await prisma.goalKeyResult.aggregate({
      where: { GoalId: goalId },
      _max: { Position: true },
    });

    return prisma.goalKeyResult.create({
      data: {
        GoalId: goalId,
        Title: input.title,
        Unit: input.unit ?? null,
        TargetValue: input.targetValue ?? 100,
        CurrentValue: input.currentValue ?? 0,
        Position: (maxPos._max.Position ?? 0) + 1,
      },
    });
  }

  public static async updateKeyResult(orgId: string, goalId: string, keyResultId: string, input: UpdateKeyResultInput) {
    const kr = await prisma.goalKeyResult.findFirst({
      where: { Id: keyResultId, GoalId: goalId, Goal: { OrgId: orgId, DeletedAt: null } },
    });
    if (!kr) throw new NotFoundError('Resultado clave no encontrado');

    const data: any = {};
    if (input.title !== undefined) data.Title = input.title;
    if (input.unit !== undefined) data.Unit = input.unit;
    if (input.targetValue !== undefined) data.TargetValue = input.targetValue;
    if (input.currentValue !== undefined) data.CurrentValue = input.currentValue;
    if (input.isDone !== undefined) data.IsDone = input.isDone;
    if (input.position !== undefined) data.Position = input.position;

    return prisma.goalKeyResult.update({ where: { Id: keyResultId }, data });
  }

  public static async deleteKeyResult(orgId: string, goalId: string, keyResultId: string) {
    const kr = await prisma.goalKeyResult.findFirst({
      where: { Id: keyResultId, GoalId: goalId, Goal: { OrgId: orgId, DeletedAt: null } },
    });
    if (!kr) throw new NotFoundError('Resultado clave no encontrado');

    await prisma.goalKeyResult.delete({ where: { Id: keyResultId } });
    return { success: true };
  }
}
