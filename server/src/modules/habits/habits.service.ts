import { prisma } from '../../shared/database/prisma';
import { NotFoundError } from '../../shared/errors/custom-errors';
import { z } from 'zod';
import { createHabitSchema, updateHabitSchema } from './habits.validation';
import { XpService } from '../xp/xp.service';

type CreateInput = z.infer<typeof createHabitSchema>;
type UpdateInput = z.infer<typeof updateHabitSchema>;

const CHECKIN_WINDOW_DAYS = 90;

export class HabitService {
  public static async list(orgId: string, areaId?: string) {
    const since = new Date();
    since.setDate(since.getDate() - CHECKIN_WINDOW_DAYS);

    return prisma.habit.findMany({
      where: {
        OrgId: orgId,
        DeletedAt: null,
        IsArchived: false,
        ...(areaId ? { AreaId: areaId } : {}),
      },
      include: {
        Area: { select: { Id: true, Name: true, Color: true, Icon: true } },
        Checkins: { where: { Date: { gte: since } }, orderBy: { Date: 'asc' } },
      },
      orderBy: { CreatedAt: 'asc' },
    });
  }

  public static async create(orgId: string, input: CreateInput) {
    const area = await prisma.area.findFirst({ where: { Id: input.areaId, OrgId: orgId, DeletedAt: null } });
    if (!area) throw new NotFoundError('Área de vida no encontrada');

    return prisma.habit.create({
      data: {
        OrgId: orgId,
        AreaId: input.areaId,
        Title: input.title,
        Icon: input.icon ?? null,
        Color: input.color ?? '#6C5CE7',
        Frequency: input.frequency ?? 'daily',
        TargetPerWeek: input.targetPerWeek ?? 7,
      },
      include: { Area: { select: { Id: true, Name: true, Color: true, Icon: true } }, Checkins: true },
    });
  }

  public static async update(orgId: string, habitId: string, input: UpdateInput) {
    const habit = await prisma.habit.findFirst({ where: { Id: habitId, OrgId: orgId, DeletedAt: null } });
    if (!habit) throw new NotFoundError('Hábito no encontrado');

    const data: any = {};
    if (input.title !== undefined) data.Title = input.title;
    if (input.icon !== undefined) data.Icon = input.icon;
    if (input.color !== undefined) data.Color = input.color;
    if (input.frequency !== undefined) data.Frequency = input.frequency;
    if (input.targetPerWeek !== undefined) data.TargetPerWeek = input.targetPerWeek;
    if (input.isArchived !== undefined) data.IsArchived = input.isArchived;

    return prisma.habit.update({
      where: { Id: habitId },
      data,
      include: { Area: { select: { Id: true, Name: true, Color: true, Icon: true } }, Checkins: true },
    });
  }

  public static async delete(orgId: string, habitId: string) {
    const habit = await prisma.habit.findFirst({ where: { Id: habitId, OrgId: orgId, DeletedAt: null } });
    if (!habit) throw new NotFoundError('Hábito no encontrado');
    await prisma.habit.update({ where: { Id: habitId }, data: { DeletedAt: new Date() } });
    return { success: true };
  }

  public static async toggleCheckin(orgId: string, habitId: string, dateStr: string) {
    const habit = await prisma.habit.findFirst({ where: { Id: habitId, OrgId: orgId, DeletedAt: null } });
    if (!habit) throw new NotFoundError('Hábito no encontrado');

    const date = new Date(`${dateStr}T00:00:00.000Z`);
    const existing = await prisma.habitCheckin.findUnique({
      where: { HabitId_Date: { HabitId: habitId, Date: date } },
    });

    if (existing) {
      await prisma.habitCheckin.delete({ where: { Id: existing.Id } });
      await XpService.revokeHabitCheckin(habitId, date);
    } else {
      await prisma.habitCheckin.create({ data: { HabitId: habitId, Date: date } });
      await XpService.creditHabitCheckin(orgId, habit.AreaId, habitId, date);
    }

    const since = new Date();
    since.setDate(since.getDate() - CHECKIN_WINDOW_DAYS);
    return prisma.habit.findFirst({
      where: { Id: habitId },
      include: {
        Area: { select: { Id: true, Name: true, Color: true, Icon: true } },
        Checkins: { where: { Date: { gte: since } }, orderBy: { Date: 'asc' } },
      },
    });
  }
}
