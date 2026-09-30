import { FastifyRequest, FastifyReply } from 'fastify';
import { HabitService } from './habits.service';
import { createHabitSchema, updateHabitSchema, toggleCheckinSchema, listHabitsSchema } from './habits.validation';

export class HabitController {
  static async list(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { areaId } = listHabitsSchema.parse(req.query);
    const data = await HabitService.list(orgId!, areaId);
    return reply.send({ success: true, data });
  }

  static async create(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const input = createHabitSchema.parse(req.body);
    const data = await HabitService.create(orgId!, input);
    return reply.status(201).send({ success: true, data });
  }

  static async update(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { habitId } = req.params as any;
    const input = updateHabitSchema.parse(req.body);
    const data = await HabitService.update(orgId!, habitId, input);
    return reply.send({ success: true, data });
  }

  static async delete(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { habitId } = req.params as any;
    await HabitService.delete(orgId!, habitId);
    return reply.send({ success: true });
  }

  static async toggleCheckin(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { habitId } = req.params as any;
    const { date } = toggleCheckinSchema.parse(req.body);
    const data = await HabitService.toggleCheckin(orgId!, habitId, date);
    return reply.send({ success: true, data });
  }
}
