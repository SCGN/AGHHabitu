import { FastifyRequest } from 'fastify';
import { ForbiddenError } from '../platform';
import { services } from '../shared/services';

/** La pertenencia a la organización viaja como claim firmado; el slug de la URL debe coincidir con él (A-4). */
export const requireOrgMember = (request: FastifyRequest) => services().kit.requireOrg(request);

/** Exige que el rol del token sea `owner` (Owner de la plataforma) (va después de `requireOrgMember`). */
export const requireOrgOwner = async (request: FastifyRequest) => {
  if (request.membership?.Role !== 'owner') {
    throw new ForbiddenError('Solo el Owner de la plataforma puede ver el manual de la API', 'OWNER_REQUIRED');
  }
};
