import './fastify-types';

/**
 * Integración con la plataforma GradualHQ sin código compartido: todo es HTTP con el host (JWKS, canal firmado v2,
 * bus de eventos y relay). El contrato lo fija la especificación del host (`openapi/platform.json`).
 */
export * from './errors';
export * from './error-handler';
export * from './auth';
export * from './capabilities';
export * from './host-client';
export * from './access-client';
export * from './inbound';
export * from './satellite-kit';
export * from './standalone-kit';
