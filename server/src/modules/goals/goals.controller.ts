import { FastifyRequest, FastifyReply } from 'fastify';
import { GoalService } from './goals.service';
import {
  createGoalSchema,
  updateGoalSchema,
  listGoalsSchema,
  createKeyResultSchema,
  updateKeyResultSchema,
} from './goals.validation';
import { actorOf } from '../../shared/actor';

export class GoalController {
  static async list(req: FastifyRequest, reply: FastifyReply) {
    const query = listGoalsSchema.parse(req.query);
    const data = await GoalService.list(actorOf(req), query);
    return reply.send({ success: true, data });
  }

  static async getById(req: FastifyRequest, reply: FastifyReply) {
    const { id } = req.params as any;
    const data = await GoalService.getById(actorOf(req), id);
    return reply.send({ success: true, data });
  }

  static async create(req: FastifyRequest, reply: FastifyReply) {
    const input = createGoalSchema.parse(req.body);
    const data = await GoalService.create(actorOf(req), input);
    return reply.status(201).send({ success: true, data });
  }

  static async update(req: FastifyRequest, reply: FastifyReply) {
    const { id } = req.params as any;
    const input = updateGoalSchema.parse(req.body);
    const data = await GoalService.update(actorOf(req), id, input);
    return reply.send({ success: true, data });
  }

  static async delete(req: FastifyRequest, reply: FastifyReply) {
    const { id } = req.params as any;
    await GoalService.delete(actorOf(req), id);
    return reply.send({ success: true });
  }

  static async addKeyResult(req: FastifyRequest, reply: FastifyReply) {
    const { id } = req.params as any;
    const input = createKeyResultSchema.parse(req.body);
    const data = await GoalService.addKeyResult(actorOf(req), id, input);
    return reply.status(201).send({ success: true, data });
  }

  static async updateKeyResult(req: FastifyRequest, reply: FastifyReply) {
    const { id, krId } = req.params as any;
    const input = updateKeyResultSchema.parse(req.body);
    const data = await GoalService.updateKeyResult(actorOf(req), id, krId, input);
    return reply.send({ success: true, data });
  }

  static async deleteKeyResult(req: FastifyRequest, reply: FastifyReply) {
    const { id, krId } = req.params as any;
    await GoalService.deleteKeyResult(actorOf(req), id, krId);
    return reply.send({ success: true });
  }
}
