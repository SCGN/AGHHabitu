import { FastifyRequest } from 'fastify';
import { ForbiddenError } from '../platform';
import { services } from '../shared/services';

/** La pertenencia a la organización viaja como claim firmado; el slug de la URL debe coincidir con él (A-4). */
export const requireOrgMember = (request: FastifyRequest) => services().kit.requireOrg(request);

/** Exige que el rol del token en la organización sea `owner` (va después de `requireOrgMember`). */
export const requireOrgOwner = async (request: FastifyRequest) => {
  if (request.membership?.Role !== 'owner') {
    throw new ForbiddenError('Solo el propietario de la organización puede ver el manual de la API', 'OWNER_REQUIRED');
  }
};
