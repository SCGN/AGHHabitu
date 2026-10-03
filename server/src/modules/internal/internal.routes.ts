import { FastifyInstance } from 'fastify';
import { goalLookupRequestSchema, type GoalLookupResponse } from '../../platform/contracts';
import { signedRoutesPlugin } from '../../platform';
import { prisma } from '../../shared/prisma';
import { services } from '../../shared/services';

async function lookupGoals(body: unknown): Promise<GoalLookupResponse> {
  const { orgId, goalIds } = goalLookupRequestSchema.parse(body);
  const goals = await prisma.goal.findMany({ where: { OrgId: orgId, Id: { in: goalIds } }, select: { Id: true, ProjectId: true, Title: true, Color: true, Status: true, DeletedAt: true } });
  return { goals: goals.map((g) => ({ id: g.Id, projectId: g.ProjectId, title: g.Title, color: g.Color, status: g.Status, isDeleted: g.DeletedAt !== null })) };
}

/** Rutas servicio-a-servicio: GradualHQ Kanban consulta aquí, a través del relay del host, los objetivos que enlaza a sus tarjetas. */
export async function internalRoutes(fastify: FastifyInstance) {
  await fastify.register(signedRoutesPlugin, {
    inbound: services().inbound,
    routes: { '/api/v1/internal/goals/lookup': lookupGoals },
  });
}
