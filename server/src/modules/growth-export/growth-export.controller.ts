import { FastifyRequest, FastifyReply } from 'fastify';
import { GrowthExportService } from './growth-export.service';

export class GrowthExportController {
  static async export(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const data = await GrowthExportService.exportOrg(orgId!);
    return reply.send({ success: true, data });
  }
}
