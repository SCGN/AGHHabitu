import { FastifyInstance } from 'fastify';
import { WeeklyActionController } from './weekly-actions.controller';
import { authenticate } from '../../middleware/auth-middleware';
import { requireOrgMember } from '../../middleware/org-middleware';

export async function weeklyActionRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireOrgMember);

  fastify.get('/weekly-actions', WeeklyActionController.list);
  fastify.post('/weekly-actions', WeeklyActionController.create);
  fastify.put('/weekly-actions/:actionId', WeeklyActionController.update);
  fastify.delete('/weekly-actions/:actionId', WeeklyActionController.delete);
  fastify.post('/weekly-actions/archive', WeeklyActionController.archivePreviousWeek);
}
