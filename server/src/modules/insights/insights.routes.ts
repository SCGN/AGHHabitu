import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { MetricsSummary, SearchHit } from '../../platform/contracts';
import { prisma } from '../../shared/prisma';
import { services } from '../../shared/services';
import { actorOf } from '../../shared/actor';
import { areaRef, assertVisible, filterVisible, goalRef, projectRef } from '../../shared/resource-access';

const APP = 'gradualhq-habitu';

const goalResources = (g: { Id: string; AreaId: string; ProjectId: string | null }) => [
  areaRef(g.AreaId),
  goalRef(g.Id),
  ...(g.ProjectId ? [projectRef(g.ProjectId)] : []),
];

/** Contratos federados que consume el host: búsqueda global, contadores y papelera (Habitu no tiene elementos restaurables). */
export async function insightsRoutes(fastify: FastifyInstance) {
  const { authenticate, requireOrg } = services().kit;
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireOrg);

  fastify.get('/search', async (request): Promise<{ hits: SearchHit[] }> => {
    const { q } = z.object({ q: z.string().trim().max(200).default('') }).parse(request.query);
    if (!q) return { hits: [] };
    const actor = actorOf(request);
    const contains = { contains: q, mode: 'insensitive' as const };

    const [goalRows, habits] = await Promise.all([
      prisma.goal.findMany({ where: { OrgId: actor.orgId, DeletedAt: null, Title: contains }, select: { Id: true, Title: true, AreaId: true, ProjectId: true }, take: 50 }),
      prisma.habit.findMany({ where: { OrgId: actor.orgId, UserId: actor.userId, DeletedAt: null, Title: contains }, select: { Id: true, Title: true }, take: 10 }),
    ]);
    const goals = (await filterVisible(actor, goalRows, goalResources)).slice(0, 10);
    return {
      hits: [
        ...goals.map((g): SearchHit => ({ app: APP, type: 'goal', id: g.Id, title: g.Title })),
        ...habits.map((h): SearchHit => ({ app: APP, type: 'habit', id: h.Id, title: h.Title })),
      ],
    };
  });

  fastify.get('/metrics/summary', async (request): Promise<MetricsSummary> => {
    const { projectId } = z.object({ projectId: z.string().optional() }).parse(request.query);
    const actor = actorOf(request);
    const orgId = actor.orgId;
    if (projectId) await assertVisible(actor, [projectRef(projectId)], 'Proyecto no encontrado');

    const goalRows = await prisma.goal.findMany({
      where: { OrgId: orgId, DeletedAt: null, ...(projectId ? { ProjectId: projectId } : {}) },
      select: { Id: true, AreaId: true, ProjectId: true, Status: true },
    });
    const goals = await filterVisible(actor, goalRows, goalResources);
    const totalGoals = goals.length;
    const completedGoals = goals.filter((g) => g.Status === 'completado').length;
    if (projectId) return { app: APP, counters: { totalGoals, completedGoals } };

    const areaRows = await prisma.area.findMany({ where: { OrgId: orgId, DeletedAt: null }, select: { Id: true } });
    const areas = (await filterVisible(actor, areaRows, (a) => [areaRef(a.Id)])).length;
    const habits = await prisma.habit.count({ where: { OrgId: orgId, UserId: actor.userId, DeletedAt: null } });
    return { app: APP, counters: { totalGoals, completedGoals, areas, habits } };
  });

  fastify.get('/trash', async () => ({ items: [] }));
}
