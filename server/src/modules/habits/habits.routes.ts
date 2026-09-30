import { FastifyInstance } from 'fastify';
import { HabitController } from './habits.controller';
import { authenticate } from '../../middleware/auth-middleware';
import { requireOrgMember } from '../../middleware/org-middleware';

export async function habitRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireOrgMember);

  fastify.get('/habits', HabitController.list);
  fastify.post('/habits', HabitController.create);
  fastify.patch('/habits/:habitId', HabitController.update);
  fastify.delete('/habits/:habitId', HabitController.delete);
  fastify.post('/habits/:habitId/checkins', HabitController.toggleCheckin);
}
