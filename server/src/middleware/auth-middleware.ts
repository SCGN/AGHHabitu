import { FastifyRequest } from 'fastify';
import { services } from '../shared/services';

/** Autentica con el token acotado (aud = gradualhq-habitu) verificado con la clave pública: sin consultar la base de GradualHQ. */
export const authenticate = (request: FastifyRequest) => services().kit.authenticate(request);
