import { prisma } from '../../shared/database/prisma';
import { NotFoundError } from '../../shared/errors/custom-errors';
import { z } from 'zod';
import { createJournalSchema, updateJournalSchema, listJournalSchema } from './journal.validation';
import { XpService } from '../xp/xp.service';

type CreateInput = z.infer<typeof createJournalSchema>;
type UpdateInput = z.infer<typeof updateJournalSchema>;
type ListQuery = z.infer<typeof listJournalSchema>;

const journalInclude = {
  Area: { select: { Id: true, Name: true, Color: true, Icon: true } },
  Goal: { select: { Id: true, Title: true } },
};

export class JournalService {
  public static async list(orgId: string, query: ListQuery) {
    const where: any = { OrgId: orgId, DeletedAt: null };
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

  public static async create(orgId: string, input: CreateInput) {
    if (input.areaId) {
      const area = await prisma.area.findFirst({ where: { Id: input.areaId, OrgId: orgId, DeletedAt: null } });
      if (!area) throw new NotFoundError('Área no encontrada');
    }
    if (input.goalId) {
      const goal = await prisma.goal.findFirst({ where: { Id: input.goalId, OrgId: orgId, DeletedAt: null } });
      if (!goal) throw new NotFoundError('Objetivo no encontrado');
    }

    const entry = await prisma.journalEntry.create({
      data: {
        OrgId: orgId,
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

  public static async update(orgId: string, id: string, input: UpdateInput) {
    const entry = await prisma.journalEntry.findFirst({ where: { Id: id, OrgId: orgId, DeletedAt: null } });
    if (!entry) throw new NotFoundError('Entrada de diario no encontrada');

    const data: any = {};
    if (input.content !== undefined) data.Content = input.content;

    return prisma.journalEntry.update({ where: { Id: id }, data, include: journalInclude });
  }

  public static async delete(orgId: string, id: string) {
    const entry = await prisma.journalEntry.findFirst({ where: { Id: id, OrgId: orgId, DeletedAt: null } });
    if (!entry) throw new NotFoundError('Entrada de diario no encontrada');
    await prisma.journalEntry.update({ where: { Id: id }, data: { DeletedAt: new Date() } });
    return { success: true };
  }
}
