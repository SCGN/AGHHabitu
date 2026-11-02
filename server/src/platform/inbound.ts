import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { eventEnvelopeSchema, type EventEnvelope } from './contracts/events';
import { BadRequestError, UnauthorizedError } from './errors';
import { HOST_APP_ID, NONCE_RETENTION_MS, readV2Headers, verifyV2, type V2Headers } from './signature-v2';

/** Registro de nonces ya vistos: `false` si el nonce ya se había usado (repetición). */
export interface NonceStore {
  claim(appKey: string, nonce: string, expiresAt: Date): Promise<boolean>;
}

/** Registro de eventos ya procesados: hace idempotente la entrega "al menos una vez" del bus. */
export interface IdempotencyStore {
  /** Devuelve true si el id era nuevo y ha quedado registrado. */
  claim(eventId: string): Promise<boolean>;
  /** Libera un id reclamado cuyo manejador falló, para que el reintento del emisor se procese. */
  release(eventId: string): Promise<void>;
}

export interface InboundOptions {
  /** Secreto propio de esta app: con él firma el host todo lo que le envía (eventos y llamadas reenviadas). */
  appSecret: string;
  keyVersion: number;
  nonces: NonceStore;
}

const invalidSignature = () => new UnauthorizedError('Firma de la petición interna inválida', 'INTERNAL_SIGNATURE_INVALID');

function v2HeadersOf(request: FastifyRequest): V2Headers {
  try {
    const signed = readV2Headers(request.headers);
    if (signed) return signed;
  } catch {
    // cabeceras mal formadas: misma respuesta que una firma inválida
  }
  throw invalidSignature();
}

/** Solo el host llama a esta app (también cuando reenvía la llamada de otra app): ninguna app puede firmar como el host. */
export async function verifyFromHost(request: FastifyRequest, raw: string, options: InboundOptions): Promise<void> {
  const signed = v2HeadersOf(request);
  const valid =
    signed.appId === HOST_APP_ID &&
    signed.keyVersion === options.keyVersion &&
    verifyV2(options.appSecret, signed, { method: request.method, path: request.url, body: raw });
  if (!valid) throw invalidSignature();
  if (!(await options.nonces.claim(signed.appId, signed.nonce, new Date(Number(signed.timestamp) + NONCE_RETENTION_MS)))) {
    throw new UnauthorizedError('Petición interna repetida', 'INTERNAL_REPLAY');
  }
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new BadRequestError('El cuerpo de la petición interna no es JSON válido', 'INTERNAL_BAD_BODY');
  }
}

const rawBody = (request: FastifyRequest) => (typeof request.body === 'string' ? request.body : '');

export type SignedHandler = (body: unknown) => Promise<unknown>;

export interface SignedRoutesOptions {
  inbound: InboundOptions;
  /** Ruta → manejador. Solo POST con cuerpo JSON: la firma cubre el cuerpo crudo. */
  routes: Record<string, SignedHandler>;
}

/** Rutas servicio-a-servicio de esta app: no aceptan tokens de usuario, solo llamadas firmadas por el host. */
export const signedRoutesPlugin: FastifyPluginAsync<SignedRoutesOptions> = async (fastify, options) => {
  fastify.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => done(null, body));
  for (const [path, handler] of Object.entries(options.routes)) {
    fastify.post(path, async (request) => {
      const raw = rawBody(request);
      await verifyFromHost(request, raw, options.inbound);
      return handler(parseJson(raw));
    });
  }
};

export type EventHandler = (event: EventEnvelope) => Promise<void>;

export interface EventsReceiverOptions {
  inbound: InboundOptions;
  handlers: Record<string, EventHandler>;
  store: IdempotencyStore;
  path: string;
  /** Tope del cuerpo (bytes) que se lee antes de poder verificar la firma. Los eventos son pequeños. */
  bodyLimit?: number;
}

const DEFAULT_EVENT_BODY_LIMIT = 1024 * 1024;

/** Entrada del bus del host: verifica la firma, ignora tipos sin manejador y procesa cada evento una sola vez. */
export const eventsReceiverPlugin: FastifyPluginAsync<EventsReceiverOptions> = async (fastify, options) => {
  fastify.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => done(null, body));
  fastify.post(options.path, { bodyLimit: options.bodyLimit ?? DEFAULT_EVENT_BODY_LIMIT }, async (request, reply) => {
    const raw = rawBody(request);
    await verifyFromHost(request, raw, options.inbound);
    const envelope = eventEnvelopeSchema.parse(parseJson(raw));
    const handler = options.handlers[envelope.type];
    if (!handler) return reply.status(202).send({ status: 'ignored' });
    if (!(await options.store.claim(envelope.id))) return reply.status(200).send({ status: 'duplicate' });
    try {
      await handler(envelope);
    } catch (error) {
      await options.store.release(envelope.id);
      throw error;
    }
    return reply.status(200).send({ status: 'processed' });
  });
};
