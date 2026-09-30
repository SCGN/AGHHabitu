import { FastifyRequest, FastifyReply } from 'fastify';
import { AreaSnapshotService } from './area-snapshots.service';

export class AreaSnapshotController {
  static async list(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { areaId } = req.params as any;
    const data = await AreaSnapshotService.list(orgId!, areaId);
    return reply.send({ success: true, data });
  }

  static async generate(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    await AreaSnapshotService.generateForOrg(orgId!);
    return reply.send({ success: true });
  }
}
