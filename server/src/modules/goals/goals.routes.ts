import { FastifyInstance } from 'fastify';
import { GoalController } from './goals.controller';
import { authenticate } from '../../middleware/auth-middleware';
import { requireOrgMember } from '../../middleware/org-middleware';

export async function goalRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireOrgMember);

  fastify.get('/goals', GoalController.list);
  fastify.get('/goals/:id', GoalController.getById);
  fastify.post('/goals', GoalController.create);
  fastify.patch('/goals/:id', GoalController.update);
  fastify.delete('/goals/:id', GoalController.delete);

  fastify.post('/goals/:id/key-results', GoalController.addKeyResult);
  fastify.patch('/goals/:id/key-results/:krId', GoalController.updateKeyResult);
  fastify.delete('/goals/:id/key-results/:krId', GoalController.deleteKeyResult);
}
