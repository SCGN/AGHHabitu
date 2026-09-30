import { FastifyRequest } from 'fastify';
import { services } from '../shared/services';

/** La pertenencia a la organización viaja como claim firmado; el slug de la URL debe coincidir con él (A-4). */
export const requireOrgMember = (request: FastifyRequest) => services().kit.requireOrg(request);
