import { FastifyInstance } from 'fastify';
import { WinController } from './wins.controller';
import { authenticate } from '../../middleware/auth-middleware';
import { requireOrgMember } from '../../middleware/org-middleware';

export async function winRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireOrgMember);

  fastify.get('/wins', WinController.list);
  fastify.post('/wins', WinController.create);
  fastify.put('/wins/:winId', WinController.update);
  fastify.delete('/wins/:winId', WinController.delete);
}
