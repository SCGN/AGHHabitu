import { FastifyInstance } from 'fastify';
import { AreaController } from './areas.controller';
import { authenticate } from '../../middleware/auth-middleware';
import { requireOrgMember } from '../../middleware/org-middleware';

export async function areaRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireOrgMember);

  fastify.get('/areas', AreaController.list);
  fastify.post('/areas', AreaController.create);
  fastify.get('/areas/:areaId', AreaController.getById);
  fastify.put('/areas/:areaId', AreaController.update);
  fastify.delete('/areas/:areaId', AreaController.delete);
  fastify.post('/areas/:areaId/projects', AreaController.assignProject);
  fastify.delete('/areas/:areaId/projects/:projectId', AreaController.unassignProject);
  fastify.get('/areas/:areaId/xp', AreaController.getXpSummary);
  fastify.get('/areas/:areaId/rank-history', AreaController.getRankHistory);
}
