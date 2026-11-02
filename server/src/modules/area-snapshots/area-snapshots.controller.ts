import { FastifyRequest, FastifyReply } from 'fastify';
import { AreaSnapshotService } from './area-snapshots.service';
import { AreaService } from '../areas/areas.service';
import { actorOf } from '../../shared/actor';

export class AreaSnapshotController {
  static async list(req: FastifyRequest, reply: FastifyReply) {
    const actor = actorOf(req);
    const { areaId } = req.params as any;
    await AreaService.requireArea(actor, areaId);
    const data = await AreaSnapshotService.list(actor.orgId, areaId);
    return reply.send({ success: true, data });
  }

  static async generate(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    await AreaSnapshotService.generateForOrg(orgId!);
    return reply.send({ success: true });
  }
}
