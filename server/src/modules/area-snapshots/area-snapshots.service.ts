import { prisma } from '../../shared/database/prisma';
import { XpService } from '../xp/xp.service';

function isoWeekKey(d: Date): string {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function mondayOfWeek(d: Date): Date {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() - day + 1);
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

function computeHealth(lastWin: Date | null): string {
  if (!lastWin) return 'noData';
  const daysSince = (Date.now() - lastWin.getTime()) / 86400000;
  if (daysSince <= 14) return 'active';
  if (daysSince <= 30) return 'stalled';
  return 'abandoned';
}

export class AreaSnapshotService {
  public static async list(orgId: string, areaId: string) {
    return prisma.areaSnapshot.findMany({
      where: { OrgId: orgId, AreaId: areaId },
      orderBy: { WeekKey: 'asc' },
    });
  }

  public static async generateForOrg(orgId: string) {
    const areas = await prisma.area.findMany({ where: { OrgId: orgId, DeletedAt: null } });
    const now = new Date();
    const weekKey = isoWeekKey(now);
    const weekStart = mondayOfWeek(now);

    for (const area of areas) {
      const wins = await prisma.win.findMany({
        where: { OrgId: orgId, AreaId: area.Id },
        orderBy: { CompletedAt: 'desc' },
        take: 500,
      });
      const progressPct = Math.min(100, wins.length * 5);
      const health = computeHealth(wins[0]?.CompletedAt ?? null);

      await prisma.areaSnapshot.upsert({
        where: { AreaId_WeekKey: { AreaId: area.Id, WeekKey: weekKey } },
        update: { ProgressPct: progressPct, Health: health, WinsCount: wins.length },
        create: {
          OrgId: orgId,
          AreaId: area.Id,
          WeekKey: weekKey,
          ProgressPct: progressPct,
          Health: health,
          WinsCount: wins.length,
        },
      });

      if (health === 'active') {
        const consecutiveActiveWeeks = await this.countConsecutiveActiveWeeks(area.Id, weekKey);
        await XpService.creditStreakBonus(orgId, area.Id, weekStart, consecutiveActiveWeeks);
      }
    }
  }

  private static async countConsecutiveActiveWeeks(areaId: string, currentWeekKey: string): Promise<number> {
    const snapshots = await prisma.areaSnapshot.findMany({
      where: { AreaId: areaId, WeekKey: { lte: currentWeekKey } },
      orderBy: { WeekKey: 'desc' },
      take: 60,
    });
    let count = 0;
    for (const s of snapshots) {
      if (s.Health !== 'active') break;
      count++;
    }
    return count;
  }

  public static async generateForAllOrgs() {
    // Las organizaciones viven en el host: se generan las de las organizaciones que tienen áreas aquí.
    const orgs = await prisma.area.findMany({ where: { DeletedAt: null }, select: { OrgId: true }, distinct: ['OrgId'] });
    for (const org of orgs) {
      try {
        await this.generateForOrg(org.OrgId);
      } catch (err) {
        console.error(`[AreaSnapshot] Error generando snapshot para org ${org.OrgId}:`, err);
      }
    }
  }
}
