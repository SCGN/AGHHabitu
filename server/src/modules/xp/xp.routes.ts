import { FastifyInstance } from 'fastify';
import { XpController } from './xp.controller';
import { authenticate } from '../../middleware/auth-middleware';
import { requireOrgMember } from '../../middleware/org-middleware';

export async function xpRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireOrgMember);

  fastify.get('/rank-config', XpController.getRankConfig);
  fastify.put('/rank-config', XpController.updateRankConfig);
  fastify.get('/xp/leaderboard', XpController.getLeaderboard);
}
