import { prisma } from '../../shared/database/prisma';
import { NotFoundError } from '../../shared/errors/custom-errors';
import { z } from 'zod';
import { createJournalSchema, updateJournalSchema, listJournalSchema } from './journal.validation';
import { XpService } from '../xp/xp.service';
import type { Actor } from '../../shared/actor';
import { areaRef, assertVisible, goalRef, projectRef } from '../../shared/resource-access';

type CreateInput = z.infer<typeof createJournalSchema>;
type UpdateInput = z.infer<typeof updateJournalSchema>;
type ListQuery = z.infer<typeof listJournalSchema>;

const journalInclude = {
  Area: { select: { Id: true, Name: true, Color: true, Icon: true } },
  Goal: { select: { Id: true, Title: true } },
};

/** El diario es personal: toda consulta se acota por organización Y por dueño. Las entradas heredadas sin dueño solo se alcanzan por la exportación de administradores. */
export class JournalService {
  private static async requireOwn(actor: Actor, id: string) {
    const entry = await prisma.journalEntry.findFirst({ where: { Id: id, OrgId: actor.orgId, UserId: actor.userId, DeletedAt: null } });
    if (!entry) throw new NotFoundError('Entrada de diario no encontrada');
    return entry;
  }

  public static async list(actor: Actor, query: ListQuery) {
    const where: any = { OrgId: actor.orgId, UserId: actor.userId, DeletedAt: null };
    if (query.areaId) where.AreaId = query.areaId;
    if (query.goalId) where.GoalId = query.goalId;

    const skip = (query.page - 1) * query.limit;
    const [entries, total] = await Promise.all([
      prisma.journalEntry.findMany({
        where,
        include: journalInclude,
        orderBy: { CreatedAt: 'desc' },
        skip,
        take: query.limit,
      }),
      prisma.journalEntry.count({ where }),
    ]);

    return { entries, total, page: query.page, limit: query.limit };
  }

  public static async create(actor: Actor, input: CreateInput) {
    const orgId = actor.orgId;
    if (input.areaId) {
      const area = await prisma.area.findFirst({ where: { Id: input.areaId, OrgId: orgId, DeletedAt: null } });
      if (!area) throw new NotFoundError('Área no encontrada');
      await assertVisible(actor, [areaRef(area.Id)], 'Área no encontrada');
    }
    if (input.goalId) {
      const goal = await prisma.goal.findFirst({ where: { Id: input.goalId, OrgId: orgId, DeletedAt: null } });
      if (!goal) throw new NotFoundError('Objetivo no encontrado');
      await assertVisible(actor, [areaRef(goal.AreaId), goalRef(goal.Id), ...(goal.ProjectId ? [projectRef(goal.ProjectId)] : [])], 'Objetivo no encontrado');
    }

    const entry = await prisma.journalEntry.create({
      data: {
        OrgId: orgId,
        UserId: actor.userId,
        AreaId: input.areaId || null,
        GoalId: input.goalId || null,
        Content: input.content,
      },
      include: journalInclude,
    });

    if (entry.AreaId) {
      await XpService.creditJournalEntry(orgId, entry.AreaId, entry.Id);
    }

    return entry;
  }

  public static async update(actor: Actor, id: string, input: UpdateInput) {
    await this.requireOwn(actor, id);

    const data: any = {};
    if (input.content !== undefined) data.Content = input.content;

    return prisma.journalEntry.update({ where: { Id: id }, data, include: journalInclude });
  }

  public static async delete(actor: Actor, id: string) {
    await this.requireOwn(actor, id);
    await prisma.journalEntry.update({ where: { Id: id }, data: { DeletedAt: new Date() } });
    return { success: true };
  }
}
