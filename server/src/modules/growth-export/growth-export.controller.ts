import { FastifyRequest, FastifyReply } from 'fastify';
import { GrowthExportService } from './growth-export.service';
import { actorOf } from '../../shared/actor';

export class GrowthExportController {
  static async export(req: FastifyRequest, reply: FastifyReply) {
    const data = await GrowthExportService.exportFor(actorOf(req));
    return reply.send({ success: true, data });
  }
}
