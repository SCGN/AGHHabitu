import { prisma } from '../../shared/database/prisma';

export class GrowthExportService {
  public static async exportOrg(orgId: string) {
    const [areas, goals, wins, habits, journalEntries] = await Promise.all([
      prisma.area.findMany({ where: { OrgId: orgId, DeletedAt: null } }),
      prisma.goal.findMany({
        where: { OrgId: orgId, DeletedAt: null },
        include: { KeyResults: true },
      }),
      prisma.win.findMany({ where: { OrgId: orgId } }),
      prisma.habit.findMany({
        where: { OrgId: orgId, DeletedAt: null },
        include: { Checkins: true },
      }),
      prisma.journalEntry.findMany({ where: { OrgId: orgId, DeletedAt: null } }),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      version: 1,
      areas,
      goals,
      wins,
      habits,
      journalEntries,
    };
  }
}
