import { projectsByIds } from '../../shared/projects';
import { prisma } from '../../shared/database/prisma';
import { NotFoundError } from '../../shared/errors/custom-errors';
import {
  DEFAULT_GOAL_TYPE_XP,
  DEFAULT_RANK_TIERS,
  RANK_PACKS,
  xpForGoalType,
  rankForArea,
  splitMilestoneAmounts,
  newlyReachedMilestones,
} from './xp-rules';

const DEFAULT_RANK_CONFIG = {
  Enabled: true,
  XpGoalSemanal: DEFAULT_GOAL_TYPE_XP.semanal,
  XpGoalTrimestral: DEFAULT_GOAL_TYPE_XP.trimestral_90d,
  XpGoalAnual: DEFAULT_GOAL_TYPE_XP.anual,
  XpHabitCheckin: 3,
  XpJournalEntry: 5,
  XpStreak7d: 15,
  XpStreak30d: 50,
};

type RankConfigRow = Awaited<ReturnType<typeof prisma.rankConfig.findUniqueOrThrow>>;

type GoalForXp = {
  Id: string;
  ProjectId: string | null;
  AreaId: string;
  Type: string;
  XpMilestonesPaid: unknown;
};

const DORMANT_AFTER_DAYS = 30;

export class XpService {
  static async getRankConfig(orgId: string): Promise<RankConfigRow> {
    const existing = await prisma.rankConfig.findUnique({ where: { OrgId: orgId } });
    if (existing) return existing;
    return prisma.rankConfig.create({ data: { OrgId: orgId, ...DEFAULT_RANK_CONFIG } });
  }

  static async updateRankConfig(orgId: string, input: Partial<typeof DEFAULT_RANK_CONFIG>): Promise<RankConfigRow> {
    await this.getRankConfig(orgId);
    return prisma.rankConfig.update({ where: { OrgId: orgId }, data: input });
  }

  private static goalTypeXpTable(config: RankConfigRow): Record<string, number> {
    return {
      semanal: config.XpGoalSemanal,
      trimestral_90d: config.XpGoalTrimestral,
      anual: config.XpGoalAnual,
    };
  }

  static async goalTypeXpMap(orgId: string): Promise<Record<string, number>> {
    return this.goalTypeXpTable(await this.getRankConfig(orgId));
  }

  static async xpEarnedForGoals(goalIds: string[]): Promise<Map<string, number>> {
    if (goalIds.length === 0) return new Map();
    const rows = await prisma.xpEvent.groupBy({ by: ['GoalId'], where: { GoalId: { in: goalIds } }, _sum: { Xp: true } });
    return new Map(rows.filter((r) => r.GoalId).map((r) => [r.GoalId as string, r._sum.Xp ?? 0]));
  }

  /** Cobra los hitos (25/50/75/100%) recién alcanzados por un Objetivo. Idempotente. */
  static async creditMilestones(orgId: string, goal: GoalForXp, currentPercent: number): Promise<void> {
    const config = await this.getRankConfig(orgId);
    if (!config.Enabled) return;

    const paid: number[] = Array.isArray(goal.XpMilestonesPaid) ? (goal.XpMilestonesPaid as number[]) : [];
    const toPay = newlyReachedMilestones(paid, currentPercent);
    if (toPay.length === 0) return;

    const totalXp = xpForGoalType(goal.Type, this.goalTypeXpTable(config));
    const amounts = splitMilestoneAmounts(totalXp);

    await prisma.$transaction(async (tx) => {
      for (const milestone of toPay) {
        await tx.xpEvent.create({
          data: {
            GoalId: goal.Id,
            ProjectId: goal.ProjectId,
            AreaId: goal.AreaId,
            Tipo: milestone === 100 ? 'objetivo_completado' : 'hito_alcanzado',
            Hito: milestone,
            Xp: amounts[milestone],
            ReglaVersion: 2,
          },
        });
      }
      await tx.goal.update({ where: { Id: goal.Id }, data: { XpMilestonesPaid: [...paid, ...toPay] } });
    });

    await this.maybePromoteRank(orgId, goal.AreaId);
  }

  /** Acredita XP por un check-in de hábito. `date` es el día del check-in (no "ahora"), para poder revertirlo. */
  static async creditHabitCheckin(orgId: string, areaId: string, habitId: string, date: Date): Promise<void> {
    const config = await this.getRankConfig(orgId);
    if (!config.Enabled || config.XpHabitCheckin <= 0) return;
    await prisma.xpEvent.create({
      data: { AreaId: areaId, HabitId: habitId, Tipo: 'habito_checkin', Xp: config.XpHabitCheckin, ReglaVersion: 2, CreatedAt: date },
    });
    await this.maybePromoteRank(orgId, areaId);
  }

  /** Revierte el XP de un check-in desmarcado (mismo día exacto usado al acreditarlo). */
  static async revokeHabitCheckin(habitId: string, date: Date): Promise<void> {
    await prisma.xpEvent.deleteMany({ where: { HabitId: habitId, Tipo: 'habito_checkin', CreatedAt: date } });
  }

  /** Acredita XP por entrada de diario, máximo 1 vez al día por Área. */
  static async creditJournalEntry(orgId: string, areaId: string, journalId: string): Promise<void> {
    const config = await this.getRankConfig(orgId);
    if (!config.Enabled || config.XpJournalEntry <= 0) return;

    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const endOfDay = new Date(startOfDay);
    endOfDay.setUTCDate(endOfDay.getUTCDate() + 1);

    const already = await prisma.xpEvent.findFirst({
      where: { AreaId: areaId, Tipo: 'diario_entrada', CreatedAt: { gte: startOfDay, lt: endOfDay } },
    });
    if (already) return;

    await prisma.xpEvent.create({ data: { AreaId: areaId, JournalId: journalId, Tipo: 'diario_entrada', Xp: config.XpJournalEntry, ReglaVersion: 2 } });
    await this.maybePromoteRank(orgId, areaId);
  }

  /** Bonus de constancia: se llama desde el snapshot semanal. `weekStart` identifica la semana (idempotencia). */
  static async creditStreakBonus(orgId: string, areaId: string, weekStart: Date, consecutiveActiveWeeks: number): Promise<void> {
    const config = await this.getRankConfig(orgId);
    if (!config.Enabled) return;

    const toCredit: { tipo: string; xp: number }[] = [];
    if (config.XpStreak7d > 0) toCredit.push({ tipo: 'racha_semanal', xp: config.XpStreak7d });
    if (consecutiveActiveWeeks > 0 && consecutiveActiveWeeks % 4 === 0 && config.XpStreak30d > 0) {
      toCredit.push({ tipo: 'racha_mensual', xp: config.XpStreak30d });
    }

    let creditedAny = false;
    for (const { tipo, xp } of toCredit) {
      const exists = await prisma.xpEvent.findFirst({ where: { AreaId: areaId, Tipo: tipo, CreatedAt: weekStart } });
      if (exists) continue;
      await prisma.xpEvent.create({ data: { AreaId: areaId, Tipo: tipo, Xp: xp, ReglaVersion: 2, CreatedAt: weekStart } });
      creditedAny = true;
    }
    if (creditedAny) await this.maybePromoteRank(orgId, areaId);
  }

  private static async computeAreaXp(areaId: string) {
    const events = await prisma.xpEvent.findMany({ where: { AreaId: areaId }, select: { Xp: true, ProjectId: true, CreatedAt: true } });
    const totalXp = events.reduce((sum, e) => sum + e.Xp, 0);

    const byProjectMap = new Map<string, number>();
    for (const e of events) {
      const key = e.ProjectId ?? '__sin_proyecto__';
      byProjectMap.set(key, (byProjectMap.get(key) ?? 0) + e.Xp);
    }
    const distinctProjects = [...byProjectMap.keys()].filter((k) => k !== '__sin_proyecto__').length;
    const lastActivityAt = events.reduce<Date | null>((max, e) => (!max || e.CreatedAt > max ? e.CreatedAt : max), null);

    return { totalXp, byProjectMap, distinctProjects, lastActivityAt };
  }

  /**
   * Si el Área alcanzó un rango (o un prestigio) nuevo, registra cada hito intermedio saltado
   * (idempotente vía upsert) y genera un Win automático por cada uno — incluido el propio
   * ascenso de prestigio (vuelta a RANK_01 tras completar el ciclo).
   */
  private static async maybePromoteRank(orgId: string, areaId: string): Promise<void> {
    const area = await prisma.area.findUnique({ where: { Id: areaId }, select: { RankPack: true } });
    if (!area) return;

    const { totalXp, distinctProjects } = await this.computeAreaXp(areaId);
    const { rankCode, prestigeCount } = rankForArea(totalXp, distinctProjects);

    const tiersCount = DEFAULT_RANK_TIERS.length;
    const tierIndex = (code: string) => DEFAULT_RANK_TIERS.findIndex((t) => t.code === code);
    const targetAbs = prestigeCount * tiersCount + tierIndex(rankCode);

    const lastEvent = await prisma.areaRankEvent.findFirst({
      where: { AreaId: areaId },
      orderBy: [{ PrestigeCount: 'desc' }, { ReachedAt: 'desc' }],
    });
    const lastAbs = lastEvent ? lastEvent.PrestigeCount * tiersCount + tierIndex(lastEvent.RankCode) : -1;
    if (targetAbs <= lastAbs) return;

    const rankNames = RANK_PACKS[area.RankPack] ?? RANK_PACKS.expedition;
    for (let abs = lastAbs + 1; abs <= targetAbs; abs++) {
      const p = Math.floor(abs / tiersCount);
      const tier = DEFAULT_RANK_TIERS[abs % tiersCount];
      const created = await prisma.areaRankEvent.upsert({
        where: { AreaId_PrestigeCount_RankCode: { AreaId: areaId, PrestigeCount: p, RankCode: tier.code } },
        update: {},
        create: { AreaId: areaId, PrestigeCount: p, RankCode: tier.code },
      });
      if (abs > 0) {
        const baseName = rankNames[tier.code] ?? tier.code;
        const label = p > 0 ? `★${p} ${baseName}` : baseName;
        await prisma.win.create({
          data: { OrgId: orgId, AreaId: areaId, CardTitle: `¡Nuevo rango: ${label}!`, CompletedAt: created.ReachedAt },
        });
      }
    }
  }

  static async areaXpSummary(orgId: string, areaId: string) {
    const area = await prisma.area.findFirst({ where: { Id: areaId, OrgId: orgId }, select: { RankPack: true } });
    if (!area) throw new NotFoundError('Área no encontrada');

    const { totalXp, byProjectMap, distinctProjects, lastActivityAt } = await this.computeAreaXp(areaId);

    const projectIds = [...byProjectMap.keys()].filter((k) => k !== '__sin_proyecto__');
    const projectNames = await projectsByIds(orgId, projectIds);

    const byProject = [...byProjectMap.entries()]
      .map(([projectId, xp]) => ({
        projectId: projectId === '__sin_proyecto__' ? null : projectId,
        projectName: projectId === '__sin_proyecto__' ? null : (projectNames.get(projectId)?.Name ?? null),
        projectColor: projectId === '__sin_proyecto__' ? null : (projectNames.get(projectId)?.Color ?? null),
        xp,
      }))
      .sort((a, b) => b.xp - a.xp);

    const { rankCode, prestigeCount, xpInCycle, nextRankCode, nextRankAt, heldByDiversity } = rankForArea(totalXp, distinctProjects);
    const rankNames = RANK_PACKS[area.RankPack] ?? RANK_PACKS.expedition;
    const isDormant = !lastActivityAt || (Date.now() - lastActivityAt.getTime()) / 86400000 > DORMANT_AFTER_DAYS;

    return {
      totalXp,
      xpInCycle,
      prestigeCount,
      distinctProjects,
      byProject,
      rankPack: area.RankPack,
      rankCode,
      rankName: rankNames[rankCode] ?? rankCode,
      nextRankCode,
      nextRankName: nextRankCode ? (rankNames[nextRankCode] ?? nextRankCode) : null,
      nextRankAt,
      heldByDiversity,
      heldByDiversityName: heldByDiversity ? (rankNames[heldByDiversity] ?? heldByDiversity) : null,
      isDormant,
      lastActivityAt,
    };
  }

  static async rankHistory(orgId: string, areaId: string) {
    const area = await prisma.area.findFirst({ where: { Id: areaId, OrgId: orgId }, select: { RankPack: true } });
    if (!area) throw new NotFoundError('Área no encontrada');

    const events = await prisma.areaRankEvent.findMany({
      where: { AreaId: areaId },
      orderBy: [{ PrestigeCount: 'asc' }, { ReachedAt: 'asc' }],
    });
    const rankNames = RANK_PACKS[area.RankPack] ?? RANK_PACKS.expedition;
    return events.map((e) => ({
      rankCode: e.RankCode,
      prestigeCount: e.PrestigeCount,
      rankName: rankNames[e.RankCode] ?? e.RankCode,
      reachedAt: e.ReachedAt,
    }));
  }

  static async orgLeaderboard(orgId: string) {
    const config = await this.getRankConfig(orgId);
    if (!config.Enabled) return { enabled: false, entries: [] as unknown[] };

    const areas = await prisma.area.findMany({ where: { OrgId: orgId, DeletedAt: null }, select: { Id: true, CreatedById: true } });
    const areaIds = areas.map((a) => a.Id);
    if (areaIds.length === 0) return { enabled: true, entries: [] as unknown[] };

    const grouped = await prisma.xpEvent.groupBy({ by: ['AreaId'], where: { AreaId: { in: areaIds } }, _sum: { Xp: true } });
    const xpByArea = new Map(grouped.map((g) => [g.AreaId, g._sum.Xp ?? 0]));

    const xpByUser = new Map<string, number>();
    for (const area of areas) {
      if (!area.CreatedById) continue;
      const xp = xpByArea.get(area.Id) ?? 0;
      xpByUser.set(area.CreatedById, (xpByUser.get(area.CreatedById) ?? 0) + xp);
    }

    const userIds = [...xpByUser.keys()];
    const users = userIds.length
      ? await prisma.appUser.findMany({ where: { Id: { in: userIds } }, select: { Id: true, FullName: true, AvatarUrl: true } })
      : [];
    const userMap = new Map(users.map((u) => [u.Id, u]));

    const entries = userIds
      .map((userId) => ({
        userId,
        userName: userMap.get(userId)?.FullName ?? 'Usuario',
        avatarUrl: userMap.get(userId)?.AvatarUrl ?? null,
        totalXp: xpByUser.get(userId) ?? 0,
      }))
      .sort((a, b) => b.totalXp - a.totalXp);

    return { enabled: true, entries };
  }
}
