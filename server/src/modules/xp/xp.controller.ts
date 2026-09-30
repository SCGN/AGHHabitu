import { FastifyRequest, FastifyReply } from 'fastify';
import { XpService } from './xp.service';
import { updateRankConfigSchema } from './xp.validation';

export class XpController {
  static async getRankConfig(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const data = await XpService.getRankConfig(orgId!);
    return reply.send({ success: true, data });
  }

  static async updateRankConfig(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const input = updateRankConfigSchema.parse(req.body);
    const data = await XpService.updateRankConfig(orgId!, input);
    return reply.send({ success: true, data });
  }

  static async getLeaderboard(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const data = await XpService.orgLeaderboard(orgId!);
    return reply.send({ success: true, data });
  }
}
