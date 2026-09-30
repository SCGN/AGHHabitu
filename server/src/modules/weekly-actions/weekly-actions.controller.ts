import { FastifyRequest, FastifyReply } from 'fastify';
import { WeeklyActionService } from './weekly-actions.service';
import {
  createWeeklyActionSchema,
  updateWeeklyActionSchema,
  listWeeklyActionsSchema,
  archiveWeekSchema,
} from './weekly-actions.validation';

export class WeeklyActionController {
  static async list(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const query = listWeeklyActionsSchema.parse(req.query);
    const data = await WeeklyActionService.list(orgId!, query);
    return reply.send({ success: true, data });
  }

  static async create(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const input = createWeeklyActionSchema.parse(req.body);
    const data = await WeeklyActionService.create(orgId!, input);
    return reply.status(201).send({ success: true, data });
  }

  static async update(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { actionId } = req.params as any;
    const input = updateWeeklyActionSchema.parse(req.body);
    const data = await WeeklyActionService.update(orgId!, req.user!.id, actionId, input);
    return reply.send({ success: true, data });
  }

  static async delete(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { actionId } = req.params as any;
    await WeeklyActionService.delete(orgId!, actionId);
    return reply.send({ success: true });
  }

  static async archivePreviousWeek(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { weekNumber, year } = archiveWeekSchema.parse(req.body);
    const data = await WeeklyActionService.archivePreviousWeek(orgId!, weekNumber, year);
    return reply.send({ success: true, data });
  }
}
