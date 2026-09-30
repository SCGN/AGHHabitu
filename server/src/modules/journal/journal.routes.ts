import { FastifyInstance } from 'fastify';
import { JournalController } from './journal.controller';
import { authenticate } from '../../middleware/auth-middleware';
import { requireOrgMember } from '../../middleware/org-middleware';

export async function journalRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireOrgMember);

  fastify.get('/journal', JournalController.list);
  fastify.post('/journal', JournalController.create);
  fastify.patch('/journal/:id', JournalController.update);
  fastify.delete('/journal/:id', JournalController.delete);
}
