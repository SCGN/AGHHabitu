import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { MetricsSummary, SearchHit } from '@gradualhq/contracts/schemas';
import { prisma } from '../../shared/prisma';
import { services } from '../../shared/services';

const APP = 'gradualhq-habitu';

/** Contratos federados que consume el host: búsqueda global, contadores y papelera (Habitu no tiene elementos restaurables). */
export async function insightsRoutes(fastify: FastifyInstance) {
  const { authenticate, requireOrg } = services().kit;
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireOrg);

  fastify.get('/search', async (request): Promise<{ hits: SearchHit[] }> => {
    const { q } = z.object({ q: z.string().trim().max(200).default('') }).parse(request.query);
    if (!q) return { hits: [] };
    const orgId = request.organization!.Id;
    const contains = { contains: q, mode: 'insensitive' as const };

    const [goals, habits] = await Promise.all([
      prisma.goal.findMany({ where: { OrgId: orgId, DeletedAt: null, Title: contains }, select: { Id: true, Title: true }, take: 10 }),
      prisma.habit.findMany({ where: { OrgId: orgId, DeletedAt: null, Title: contains }, select: { Id: true, Title: true }, take: 10 }),
    ]);
    return {
      hits: [
        ...goals.map((g): SearchHit => ({ app: APP, type: 'goal', id: g.Id, title: g.Title })),
        ...habits.map((h): SearchHit => ({ app: APP, type: 'habit', id: h.Id, title: h.Title })),
      ],
    };
  });

  fastify.get('/metrics/summary', async (request): Promise<MetricsSummary> => {
    const { projectId } = z.object({ projectId: z.string().optional() }).parse(request.query);
    const orgId = request.organization!.Id;
    const goalWhere = { OrgId: orgId, DeletedAt: null, ...(projectId ? { ProjectId: projectId } : {}) };
    const [totalGoals, completedGoals, areas, habits] = await Promise.all([
      prisma.goal.count({ where: goalWhere }),
      prisma.goal.count({ where: { ...goalWhere, Status: 'completado' } }),
      projectId ? Promise.resolve(0) : prisma.area.count({ where: { OrgId: orgId, DeletedAt: null } }),
      projectId ? Promise.resolve(0) : prisma.habit.count({ where: { OrgId: orgId, DeletedAt: null } }),
    ]);
    return { app: APP, counters: { totalGoals, completedGoals, ...(projectId ? {} : { areas, habits }) } };
  });

  fastify.get('/trash', async () => ({ items: [] }));
}
