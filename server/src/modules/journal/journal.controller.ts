import { FastifyRequest, FastifyReply } from 'fastify';
import { JournalService } from './journal.service';
import { createJournalSchema, updateJournalSchema, listJournalSchema } from './journal.validation';
import { actorOf } from '../../shared/actor';

export class JournalController {
  static async list(req: FastifyRequest, reply: FastifyReply) {
    const query = listJournalSchema.parse(req.query);
    const data = await JournalService.list(actorOf(req), query);
    return reply.send({ success: true, data });
  }

  static async create(req: FastifyRequest, reply: FastifyReply) {
    const input = createJournalSchema.parse(req.body);
    const data = await JournalService.create(actorOf(req), input);
    return reply.status(201).send({ success: true, data });
  }

  static async update(req: FastifyRequest, reply: FastifyReply) {
    const { id } = req.params as any;
    const input = updateJournalSchema.parse(req.body);
    const data = await JournalService.update(actorOf(req), id, input);
    return reply.send({ success: true, data });
  }

  static async delete(req: FastifyRequest, reply: FastifyReply) {
    const { id } = req.params as any;
    await JournalService.delete(actorOf(req), id);
    return reply.send({ success: true });
  }
}
