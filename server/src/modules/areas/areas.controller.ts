import { FastifyRequest, FastifyReply } from 'fastify';
import { AreaService } from './areas.service';
import { createAreaSchema, updateAreaSchema, assignProjectToAreaSchema } from './areas.validation';
import { XpService } from '../xp/xp.service';
import { actorOf } from '../../shared/actor';

export class AreaController {
  static async list(req: FastifyRequest, reply: FastifyReply) {
    const data = await AreaService.list(actorOf(req));
    return reply.send({ success: true, data });
  }

  static async getById(req: FastifyRequest, reply: FastifyReply) {
    const { areaId } = req.params as any;
    const data = await AreaService.getById(actorOf(req), areaId);
    return reply.send({ success: true, data });
  }

  static async create(req: FastifyRequest, reply: FastifyReply) {
    const input = createAreaSchema.parse(req.body);
    const data = await AreaService.create(actorOf(req), input);
    return reply.status(201).send({ success: true, data });
  }

  static async update(req: FastifyRequest, reply: FastifyReply) {
    const { areaId } = req.params as any;
    const input = updateAreaSchema.parse(req.body);
    const data = await AreaService.update(actorOf(req), areaId, input);
    return reply.send({ success: true, data });
  }

  static async delete(req: FastifyRequest, reply: FastifyReply) {
    const { areaId } = req.params as any;
    await AreaService.delete(actorOf(req), areaId);
    return reply.send({ success: true });
  }

  static async assignProject(req: FastifyRequest, reply: FastifyReply) {
    const { areaId } = req.params as any;
    const { projectId } = assignProjectToAreaSchema.parse(req.body);
    const data = await AreaService.assignProject(actorOf(req), areaId, projectId);
    return reply.send({ success: true, data });
  }

  static async unassignProject(req: FastifyRequest, reply: FastifyReply) {
    const { areaId, projectId } = req.params as any;
    const data = await AreaService.unassignProject(actorOf(req), areaId, projectId);
    return reply.send({ success: true, data });
  }

  static async getXpSummary(req: FastifyRequest, reply: FastifyReply) {
    const actor = actorOf(req);
    const { areaId } = req.params as any;
    await AreaService.requireArea(actor, areaId);
    const data = await XpService.areaXpSummary(actor.orgId, areaId);
    return reply.send({ success: true, data });
  }

  static async getRankHistory(req: FastifyRequest, reply: FastifyReply) {
    const actor = actorOf(req);
    const { areaId } = req.params as any;
    await AreaService.requireArea(actor, areaId);
    const data = await XpService.rankHistory(actor.orgId, areaId);
    return reply.send({ success: true, data });
  }
}
