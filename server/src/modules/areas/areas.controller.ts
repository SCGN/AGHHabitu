import { FastifyRequest, FastifyReply } from 'fastify';
import { AreaService } from './areas.service';
import { createAreaSchema, updateAreaSchema, assignProjectToAreaSchema } from './areas.validation';
import { XpService } from '../xp/xp.service';

export class AreaController {
  static async list(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const userId = req.user?.id;
    const data = await AreaService.list(orgId!, userId!);
    return reply.send({ success: true, data });
  }

  static async getById(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const userId = req.user?.id;
    const { areaId } = req.params as any;
    const data = await AreaService.getById(orgId!, userId!, areaId);
    return reply.send({ success: true, data });
  }

  static async create(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const userId = req.user?.id;
    const input = createAreaSchema.parse(req.body);
    const data = await AreaService.create(orgId!, userId!, input);
    return reply.status(201).send({ success: true, data });
  }

  static async update(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const userId = req.user?.id;
    const { areaId } = req.params as any;
    const input = updateAreaSchema.parse(req.body);
    const data = await AreaService.update(orgId!, userId!, areaId, input);
    return reply.send({ success: true, data });
  }

  static async delete(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const userId = req.user?.id;
    const { areaId } = req.params as any;
    await AreaService.delete(orgId!, userId!, areaId);
    return reply.send({ success: true });
  }

  static async assignProject(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const userId = req.user?.id;
    const { areaId } = req.params as any;
    const { projectId } = assignProjectToAreaSchema.parse(req.body);
    const data = await AreaService.assignProject(orgId!, userId!, areaId, projectId);
    return reply.send({ success: true, data });
  }

  static async unassignProject(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const userId = req.user?.id;
    const { areaId, projectId } = req.params as any;
    const data = await AreaService.unassignProject(orgId!, userId!, areaId, projectId);
    return reply.send({ success: true, data });
  }

  static async getXpSummary(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { areaId } = req.params as any;
    const data = await XpService.areaXpSummary(orgId!, areaId);
    return reply.send({ success: true, data });
  }

  static async getRankHistory(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { areaId } = req.params as any;
    const data = await XpService.rankHistory(orgId!, areaId);
    return reply.send({ success: true, data });
  }
}
