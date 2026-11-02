import { z } from 'zod';
import { prisma } from '../../shared/database/prisma';
import { NotFoundError } from '../../shared/errors/custom-errors';
import { cardStates, syncActionToCard } from '../../shared/kanban-links';
import { requireProject } from '../../shared/projects';
import type { Actor } from '../../shared/actor';
import { areaRef, assertProjectAction, assertVisible, filterVisible } from '../../shared/resource-access';
import { createWeeklyActionSchema, listWeeklyActionsSchema, updateWeeklyActionSchema } from './weekly-actions.validation';

type CreateInput = z.infer<typeof createWeeklyActionSchema>;
type UpdateInput = z.infer<typeof updateWeeklyActionSchema>;
type ListQuery = z.infer<typeof listWeeklyActionsSchema>;
interface StoredSubtask {
  id: string;
  title: string;
  isCompleted: boolean;
  cardId?: string | null;
}

const AREA_FIELDS = { select: { Id: true, Name: true, Color: true, Icon: true } } as const;

export class WeeklyActionService {
  public static async list(actor: Actor, query: ListQuery) {
    const orgId = actor.orgId;
    const found = await prisma.weeklyAction.findMany({
      where: { OrgId: orgId, WeekNumber: query.weekNumber, Year: query.year, ArchivedAt: null, ...(query.areaId ? { AreaId: query.areaId } : {}) },
      include: { Area: AREA_FIELDS },
      orderBy: { Position: 'asc' },
    });
    const actions = await filterVisible(actor, found, (a) => [areaRef(a.AreaId)]);

    // Retrocompatibilidad: las acciones antiguas no guardaron el nombre del proyecto; se recupera de la tarjeta (Kanban),
    // solo si el usuario puede ver el proyecto de esa tarjeta.
    const missing = actions.filter((a) => a.ParentCardId && !a.ProjectName).map((a) => a.ParentCardId as string);
    if (missing.length === 0) return actions;

    const cards = await cardStates(orgId, missing, actor);
    return actions.map((a) => (a.ParentCardId && !a.ProjectName ? { ...a, ProjectName: cards.get(a.ParentCardId)?.projectName ?? null } : a));
  }

  public static async create(actor: Actor, input: CreateInput) {
    const orgId = actor.orgId;
    const area = await prisma.area.findFirst({ where: { Id: input.areaId, OrgId: orgId, DeletedAt: null } });
    if (!area) throw new NotFoundError('Área no encontrada');
    await assertVisible(actor, [areaRef(area.Id)], 'Área no encontrada');
    if (input.projectId) {
      await requireProject(orgId, input.projectId);
      await assertProjectAction(actor, input.projectId, 'create');
    }

    const last = await prisma.weeklyAction.findFirst({
      where: { OrgId: orgId, WeekNumber: input.weekNumber, Year: input.year },
      orderBy: { Position: 'desc' },
      select: { Position: true },
    });

    return prisma.weeklyAction.create({
      data: {
        OrgId: orgId,
        AreaId: input.areaId,
        Title: input.title,
        ParentCardId: input.parentCardId,
        ProjectId: input.projectId,
        ProjectName: input.projectName,
        Position: (last?.Position ?? 0) + 1024,
        WeekNumber: input.weekNumber,
        Year: input.year,
      },
      include: { Area: AREA_FIELDS },
    });
  }

  /**
   * Actualiza una acción y, si está vinculada a una tarjeta, se lo comunica a GradualHQ Kanban (comando firmado).
   * Si Kanban no responde el cambio se conserva aquí: la acción semanal no se pierde por un fallo del otro dominio.
   */
  public static async update(actor: Actor, actionId: string, input: UpdateInput) {
    const orgId = actor.orgId;
    const actorId = actor.userId;
    const action = await prisma.weeklyAction.findFirst({ where: { Id: actionId, OrgId: orgId, ArchivedAt: null } });
    if (!action) throw new NotFoundError('Acción semanal no encontrada');
    await assertVisible(actor, [areaRef(action.AreaId)], 'Acción semanal no encontrada');
    if (action.ProjectId) await assertProjectAction(actor, action.ProjectId, input.isCompleted !== undefined ? 'execute' : 'edit');

    const data: Record<string, unknown> = {};
    if (input.title !== undefined) data['Title'] = input.title;
    if (input.isCompleted !== undefined) data['IsCompleted'] = input.isCompleted;
    if (input.parentCardId !== undefined) data['ParentCardId'] = input.parentCardId;
    if (input.description !== undefined) data['Description'] = input.description;
    if (input.position !== undefined) data['Position'] = input.position;

    const parentCardId = input.parentCardId !== undefined ? input.parentCardId : action.ParentCardId;
    let subtasks: StoredSubtask[] | undefined = input.subtasks;
    let projectName = action.ProjectName;

    if (parentCardId) {
      const synced = await syncActionToCard({
        orgId,
        actorId,
        cardId: parentCardId,
        title: input.title,
        description: input.description,
        isCompleted: input.isCompleted,
        subtasks: input.subtasks?.map((s) => ({ cardId: s.cardId ?? null, title: s.title, isCompleted: s.isCompleted })),
      });
      // Las subtareas nuevas vuelven con el id de la subtarjeta que Kanban ha creado (mismo orden que las enviadas).
      const created = synced?.subtasks;
      if (subtasks && created) subtasks = subtasks.map((s, i) => ({ ...s, cardId: created[i]?.cardId ?? s.cardId ?? null }));
      if (!projectName && synced?.card) projectName = synced.card.projectName;
    }

    if (subtasks !== undefined) data['Subtasks'] = subtasks;
    if (projectName && projectName !== action.ProjectName) data['ProjectName'] = projectName;

    return prisma.weeklyAction.update({ where: { Id: actionId }, data, include: { Area: AREA_FIELDS } });
  }

  public static async delete(actor: Actor, actionId: string) {
    const action = await prisma.weeklyAction.findFirst({ where: { Id: actionId, OrgId: actor.orgId } });
    if (!action) throw new NotFoundError('Acción semanal no encontrada');
    await assertVisible(actor, [areaRef(action.AreaId)], 'Acción semanal no encontrada');
    if (action.ProjectId) await assertProjectAction(actor, action.ProjectId, 'delete');
    return prisma.weeklyAction.delete({ where: { Id: actionId } });
  }

  /**
   * Kanban → Habitu (evento card.updated): una tarjeta vinculada cambió de título o de columna final.
   * Idempotente: aplicar dos veces el mismo evento deja el mismo estado.
   */
  public static async applyCardUpdate(
    orgId: string,
    update: { cardId: string; parentCardId?: string | null; title?: string; isDone?: boolean; detachedFromCardId?: string },
  ) {
    if (update.detachedFromCardId) await this.removeSubtask(orgId, update.detachedFromCardId, update.cardId);

    const linked = await prisma.weeklyAction.findFirst({ where: { ParentCardId: update.cardId, OrgId: orgId, ArchivedAt: null } });
    if (linked) {
      const data: Record<string, unknown> = {};
      if (update.title !== undefined) data['Title'] = update.title;
      if (update.isDone !== undefined) data['IsCompleted'] = update.isDone;
      if (Object.keys(data).length > 0) await prisma.weeklyAction.update({ where: { Id: linked.Id }, data });
    }

    if (!update.parentCardId) return;
    const parent = await prisma.weeklyAction.findFirst({ where: { ParentCardId: update.parentCardId, OrgId: orgId, ArchivedAt: null } });
    const subtasks = (parent?.Subtasks as unknown as StoredSubtask[] | null) ?? [];
    const subtask = subtasks.find((s) => s.cardId === update.cardId);
    if (!parent || !subtask) return;
    if (update.title !== undefined) subtask.title = update.title;
    if (update.isDone !== undefined) subtask.isCompleted = update.isDone;
    await prisma.weeklyAction.update({ where: { Id: parent.Id }, data: { Subtasks: subtasks as unknown as object } });
  }

  /** Kanban → Habitu (evento card.deleted): se deshacen los vínculos de la tarjeta con acciones semanales y objetivos. */
  public static async applyCardDeleted(orgId: string, card: { cardId: string; parentCardId?: string | null; goalId?: string | null }) {
    if (card.parentCardId) await this.removeSubtask(orgId, card.parentCardId, card.cardId);
    await prisma.weeklyAction.updateMany({ where: { OrgId: orgId, ParentCardId: card.cardId, ArchivedAt: null }, data: { ParentCardId: null } });

    if (!card.goalId) return;
    const goal = await prisma.goal.findFirst({ where: { Id: card.goalId, OrgId: orgId, DeletedAt: null } });
    const subtasks = (goal?.Subtasks as unknown as StoredSubtask[] | null) ?? [];
    const remaining = subtasks.filter((s) => s.cardId !== card.cardId);
    if (goal && remaining.length !== subtasks.length) await prisma.goal.update({ where: { Id: goal.Id }, data: { Subtasks: remaining as unknown as object } });
  }

  private static async removeSubtask(orgId: string, parentCardId: string, subtaskCardId: string) {
    const parent = await prisma.weeklyAction.findFirst({ where: { ParentCardId: parentCardId, OrgId: orgId, ArchivedAt: null } });
    const subtasks = (parent?.Subtasks as unknown as StoredSubtask[] | null) ?? [];
    const remaining = subtasks.filter((s) => s.cardId !== subtaskCardId);
    if (parent && remaining.length !== subtasks.length) await prisma.weeklyAction.update({ where: { Id: parent.Id }, data: { Subtasks: remaining as unknown as object } });
  }

  public static async archivePreviousWeek(orgId: string, weekNumber: number, year: number) {
    const result = await prisma.weeklyAction.updateMany({
      where: { OrgId: orgId, WeekNumber: weekNumber, Year: year, ArchivedAt: null },
      data: { ArchivedAt: new Date() },
    });
    return { archived: result.count };
  }

  public static async archiveCurrentWeekGlobal(now: Date = new Date()): Promise<number> {
    const { weekNumber, year } = getISOWeek(now);
    const result = await prisma.weeklyAction.updateMany({
      where: { WeekNumber: weekNumber, Year: year, ArchivedAt: null },
      data: { ArchivedAt: new Date() },
    });
    return result.count;
  }
}

export function getISOWeek(date: Date): { weekNumber: number; year: number } {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNumber = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { weekNumber, year: d.getUTCFullYear() };
}
