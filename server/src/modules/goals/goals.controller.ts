import { FastifyRequest, FastifyReply } from 'fastify';
import { GoalService } from './goals.service';
import {
  createGoalSchema,
  updateGoalSchema,
  listGoalsSchema,
  createKeyResultSchema,
  updateKeyResultSchema,
} from './goals.validation';

export class GoalController {
  static async list(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const query = listGoalsSchema.parse(req.query);
    const data = await GoalService.list(orgId!, query);
    return reply.send({ success: true, data });
  }

  static async getById(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { id } = req.params as any;
    const data = await GoalService.getById(orgId!, id);
    return reply.send({ success: true, data });
  }

  static async create(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const input = createGoalSchema.parse(req.body);
    const data = await GoalService.create(orgId!, input);
    return reply.status(201).send({ success: true, data });
  }

  static async update(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { id } = req.params as any;
    const input = updateGoalSchema.parse(req.body);
    const data = await GoalService.update(orgId!, id, input);
    return reply.send({ success: true, data });
  }

  static async delete(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { id } = req.params as any;
    await GoalService.delete(orgId!, id);
    return reply.send({ success: true });
  }

  static async addKeyResult(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { id } = req.params as any;
    const input = createKeyResultSchema.parse(req.body);
    const data = await GoalService.addKeyResult(orgId!, id, input);
    return reply.status(201).send({ success: true, data });
  }

  static async updateKeyResult(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { id, krId } = req.params as any;
    const input = updateKeyResultSchema.parse(req.body);
    const data = await GoalService.updateKeyResult(orgId!, id, krId, input);
    return reply.send({ success: true, data });
  }

  static async deleteKeyResult(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { id, krId } = req.params as any;
    await GoalService.deleteKeyResult(orgId!, id, krId);
    return reply.send({ success: true });
  }
}
