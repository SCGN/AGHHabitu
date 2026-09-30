import { FastifyInstance } from 'fastify';
import { AreaSnapshotController } from './area-snapshots.controller';
import { authenticate } from '../../middleware/auth-middleware';
import { requireOrgMember } from '../../middleware/org-middleware';

export async function areaSnapshotRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireOrgMember);

  fastify.get('/areas/:areaId/snapshots', AreaSnapshotController.list);
  fastify.post('/areas/snapshots/generate', AreaSnapshotController.generate);
}
