import { FastifyRequest, FastifyReply } from 'fastify';
import { JournalService } from './journal.service';
import { createJournalSchema, updateJournalSchema, listJournalSchema } from './journal.validation';

export class JournalController {
  static async list(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const query = listJournalSchema.parse(req.query);
    const data = await JournalService.list(orgId!, query);
    return reply.send({ success: true, data });
  }

  static async create(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const input = createJournalSchema.parse(req.body);
    const data = await JournalService.create(orgId!, input);
    return reply.status(201).send({ success: true, data });
  }

  static async update(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { id } = req.params as any;
    const input = updateJournalSchema.parse(req.body);
    const data = await JournalService.update(orgId!, id, input);
    return reply.send({ success: true, data });
  }

  static async delete(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { id } = req.params as any;
    await JournalService.delete(orgId!, id);
    return reply.send({ success: true });
  }
}
