import { FastifyReply, FastifyRequest } from 'fastify';
import { ApiManualService } from './api-manual.service';

export class ApiManualController {
  static async get(_req: FastifyRequest, reply: FastifyReply) {
    return reply.send({ success: true, data: ApiManualService.build() });
  }
}
