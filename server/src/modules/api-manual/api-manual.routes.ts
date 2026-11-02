import { FastifyInstance } from 'fastify';
import { ApiManualController } from './api-manual.controller';
import { authenticate } from '../../middleware/auth-middleware';
import { requireOrgMember, requireOrgOwner } from '../../middleware/org-middleware';

/** Manual de la API: solo el propietario de la organización (se valida aquí, en el servidor, no en la interfaz). */
export async function apiManualRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireOrgMember);
  fastify.addHook('preHandler', requireOrgOwner);

  fastify.get('/api-manual', ApiManualController.get);
}
