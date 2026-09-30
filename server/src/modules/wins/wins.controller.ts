import { FastifyRequest, FastifyReply } from 'fastify';
import { WinService } from './wins.service';
import { createWinSchema, updateWinSchema, listWinsSchema } from './wins.validation';

export class WinController {
  static async list(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const query = listWinsSchema.parse(req.query);
    const data = await WinService.list(orgId!, query);
    return reply.send({ success: true, data });
  }

  static async create(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const input = createWinSchema.parse(req.body);
    const data = await WinService.create(orgId!, input);
    return reply.status(201).send({ success: true, data });
  }

  static async update(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { winId } = req.params as any;
    const input = updateWinSchema.parse(req.body);
    const data = await WinService.update(orgId!, winId, input);
    return reply.send({ success: true, data });
  }

  static async delete(req: FastifyRequest, reply: FastifyReply) {
    const orgId = req.organization?.Id;
    const { winId } = req.params as any;
    await WinService.delete(orgId!, winId);
    return reply.send({ success: true });
  }
}
