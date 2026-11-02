import type { FastifyRequest } from 'fastify';
import { isOrgAdmin } from '../platform';

/** Quién hace la petición: organización y usuario salen siempre de los claims del token, nunca del cuerpo. */
export interface Actor {
  orgId: string;
  userId: string;
  isAdmin: boolean;
}

export const actorOf = (req: FastifyRequest): Actor => ({
  orgId: req.organization!.Id,
  userId: req.user!.id,
  isAdmin: isOrgAdmin(req.membership?.Role),
});
