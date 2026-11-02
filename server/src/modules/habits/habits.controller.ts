import { FastifyRequest, FastifyReply } from 'fastify';
import { HabitService } from './habits.service';
import { createHabitSchema, updateHabitSchema, toggleCheckinSchema, listHabitsSchema } from './habits.validation';
import { actorOf } from '../../shared/actor';

export class HabitController {
  static async list(req: FastifyRequest, reply: FastifyReply) {
    const { areaId } = listHabitsSchema.parse(req.query);
    const data = await HabitService.list(actorOf(req), areaId);
    return reply.send({ success: true, data });
  }

  static async create(req: FastifyRequest, reply: FastifyReply) {
    const input = createHabitSchema.parse(req.body);
    const data = await HabitService.create(actorOf(req), input);
    return reply.status(201).send({ success: true, data });
  }

  static async update(req: FastifyRequest, reply: FastifyReply) {
    const { habitId } = req.params as any;
    const input = updateHabitSchema.parse(req.body);
    const data = await HabitService.update(actorOf(req), habitId, input);
    return reply.send({ success: true, data });
  }

  static async delete(req: FastifyRequest, reply: FastifyReply) {
    const { habitId } = req.params as any;
    await HabitService.delete(actorOf(req), habitId);
    return reply.send({ success: true });
  }

  static async toggleCheckin(req: FastifyRequest, reply: FastifyReply) {
    const { habitId } = req.params as any;
    const { date } = toggleCheckinSchema.parse(req.body);
    const data = await HabitService.toggleCheckin(actorOf(req), habitId, date);
    return reply.send({ success: true, data });
  }
}
