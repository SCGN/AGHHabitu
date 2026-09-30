import { FastifyInstance } from 'fastify';
import { GrowthExportController } from './growth-export.controller';
import { authenticate } from '../../middleware/auth-middleware';
import { requireOrgMember } from '../../middleware/org-middleware';

export async function growthExportRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireOrgMember);

  fastify.get('/growth/export', GrowthExportController.export);
}
