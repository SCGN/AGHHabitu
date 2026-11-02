import { prisma } from '../../shared/database/prisma';
import { NotFoundError } from '../../shared/errors/custom-errors';
import { z } from 'zod';
import { createHabitSchema, updateHabitSchema } from './habits.validation';
import { XpService } from '../xp/xp.service';
import type { Actor } from '../../shared/actor';
import { areaRef, assertVisible } from '../../shared/resource-access';

type CreateInput = z.infer<typeof createHabitSchema>;
type UpdateInput = z.infer<typeof updateHabitSchema>;

const CHECKIN_WINDOW_DAYS = 90;
const AREA_FIELDS = { select: { Id: true, Name: true, Color: true, Icon: true } } as const;

/** Los hábitos y sus check-ins son personales: toda consulta se acota por organización Y por dueño. */
export class HabitService {
  private static async requireOwn(actor: Actor, habitId: string) {
    const habit = await prisma.habit.findFirst({ where: { Id: habitId, OrgId: actor.orgId, UserId: actor.userId, DeletedAt: null } });
    if (!habit) throw new NotFoundError('Hábito no encontrado');
    return habit;
  }

  public static async list(actor: Actor, areaId?: string) {
    const since = new Date();
    since.setDate(since.getDate() - CHECKIN_WINDOW_DAYS);

    return prisma.habit.findMany({
      where: {
        OrgId: actor.orgId,
        UserId: actor.userId,
        DeletedAt: null,
        IsArchived: false,
        ...(areaId ? { AreaId: areaId } : {}),
      },
      include: {
        Area: AREA_FIELDS,
        Checkins: { where: { Date: { gte: since } }, orderBy: { Date: 'asc' } },
      },
      orderBy: { CreatedAt: 'asc' },
    });
  }

  public static async create(actor: Actor, input: CreateInput) {
    const area = await prisma.area.findFirst({ where: { Id: input.areaId, OrgId: actor.orgId, DeletedAt: null } });
    if (!area) throw new NotFoundError('Área de vida no encontrada');
    await assertVisible(actor, [areaRef(area.Id)], 'Área de vida no encontrada');

    return prisma.habit.create({
      data: {
        OrgId: actor.orgId,
        UserId: actor.userId,
        AreaId: input.areaId,
        Title: input.title,
        Icon: input.icon ?? null,
        Color: input.color ?? '#6C5CE7',
        Frequency: input.frequency ?? 'daily',
        TargetPerWeek: input.targetPerWeek ?? 7,
      },
      include: { Area: AREA_FIELDS, Checkins: true },
    });
  }

  public static async update(actor: Actor, habitId: string, input: UpdateInput) {
    await this.requireOwn(actor, habitId);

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
      include: { Area: AREA_FIELDS, Checkins: true },
    });
  }

  public static async delete(actor: Actor, habitId: string) {
    await this.requireOwn(actor, habitId);
    await prisma.habit.update({ where: { Id: habitId }, data: { DeletedAt: new Date() } });
    return { success: true };
  }

  public static async toggleCheckin(actor: Actor, habitId: string, dateStr: string) {
    const habit = await this.requireOwn(actor, habitId);

    const date = new Date(`${dateStr}T00:00:00.000Z`);
    const existing = await prisma.habitCheckin.findUnique({
      where: { HabitId_Date: { HabitId: habitId, Date: date } },
    });

    if (existing) {
      await prisma.habitCheckin.delete({ where: { Id: existing.Id } });
      await XpService.revokeHabitCheckin(habitId, date);
    } else {
      await prisma.habitCheckin.create({ data: { HabitId: habitId, Date: date } });
      await XpService.creditHabitCheckin(actor.orgId, habit.AreaId, habitId, date);
    }

    const since = new Date();
    since.setDate(since.getDate() - CHECKIN_WINDOW_DAYS);
    return prisma.habit.findFirst({
      where: { Id: habitId },
      include: {
        Area: AREA_FIELDS,
        Checkins: { where: { Date: { gte: since } }, orderBy: { Date: 'asc' } },
      },
    });
  }
}
