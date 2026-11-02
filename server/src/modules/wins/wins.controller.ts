import { FastifyRequest, FastifyReply } from 'fastify';
import { WinService } from './wins.service';
import { createWinSchema, updateWinSchema, listWinsSchema } from './wins.validation';
import { actorOf } from '../../shared/actor';

export class WinController {
  static async list(req: FastifyRequest, reply: FastifyReply) {
    const query = listWinsSchema.parse(req.query);
    const data = await WinService.list(actorOf(req), query);
    return reply.send({ success: true, data });
  }

  static async create(req: FastifyRequest, reply: FastifyReply) {
    const input = createWinSchema.parse(req.body);
    const data = await WinService.create(actorOf(req), input);
    return reply.status(201).send({ success: true, data });
  }

  static async update(req: FastifyRequest, reply: FastifyReply) {
    const { winId } = req.params as any;
    const input = updateWinSchema.parse(req.body);
    const data = await WinService.update(actorOf(req), winId, input);
    return reply.send({ success: true, data });
  }

  static async delete(req: FastifyRequest, reply: FastifyReply) {
    const { winId } = req.params as any;
    await WinService.delete(actorOf(req), winId);
    return reply.send({ success: true });
  }
}
