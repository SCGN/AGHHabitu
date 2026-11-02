import type { JWTVerifyGetKey } from 'jose';
import {
  cachedProjection,
  createSatelliteKit,
  remoteJwks,
  type EventPublisher,
  type IdempotencyStore,
  type InboundOptions,
  type NonceStore,
  type SatelliteKit,
} from '../platform';
import {
  cardActionSyncResponseSchema,
  cardStateResponseSchema,
  goalCardStatsResponseSchema,
  type CardActionSyncRequest,
  type CardActionSyncResponse,
  type CardStateRequest,
  type CardStateResponse,
  type GoalCardStatsRequest,
  type GoalCardStatsResponse,
} from '../platform/contracts';
import { APP_KEY, HOST_JWKS_URL, config } from '../config';
import { prisma } from './prisma';

/** GradualHQ Kanban visto desde Habitu: comandos y consultas a través del relay del host. Todas pueden fallar; quien llama degrada. */
export interface KanbanPeer {
  cardStates(request: CardStateRequest): Promise<CardStateResponse>;
  actionSync(request: CardActionSyncRequest): Promise<CardActionSyncResponse>;
  goalCardStats(request: GoalCardStatsRequest): Promise<GoalCardStatsResponse>;
}

export interface Services {
  kit: SatelliteKit;
  idempotency: IdempotencyStore;
  /** Verificación de lo que llega del host (eventos y llamadas reenviadas por el relay). */
  inbound: InboundOptions;
  kanban: KanbanPeer;
  events: EventPublisher;
}

export interface ServiceOverrides {
  /** Transporte HTTP hacia el host (tests). */
  hostFetch?: typeof fetch;
  /** Claves públicas con las que se verifican los tokens (tests: JWKS local). */
  jwks?: JWTVerifyGetKey;
}

/** Idempotencia en base de datos: sobrevive a reinicios (la entrega de eventos es "al menos una vez"). */
const dbIdempotency: IdempotencyStore = {
  async claim(eventId) {
    const { count } = await prisma.processedEvent.createMany({ data: [{ EventId: eventId }], skipDuplicates: true });
    return count === 1;
  },
  async release(eventId) {
    await prisma.processedEvent.deleteMany({ where: { EventId: eventId } });
  },
};

/** Nonces de las llamadas firmadas del host: la clave primaria detecta las repeticiones de forma atómica. */
const dbNonces: NonceStore = {
  async claim(appKey, nonce, expiresAt) {
    const { count } = await prisma.requestNonce.createMany({ data: [{ AppKey: appKey, Nonce: nonce, ExpiresAt: expiresAt }], skipDuplicates: true });
    return count === 1;
  },
};

export async function purgeExpiredNonces(now: Date = new Date()): Promise<number> {
  const { count } = await prisma.requestNonce.deleteMany({ where: { ExpiresAt: { lt: now } } });
  return count;
}

const KANBAN = 'gradualhq-kanban';

export function createServices(overrides: ServiceOverrides = {}): Services {
  const kit = createSatelliteKit({
    appKey: APP_KEY,
    keys: overrides.jwks ?? remoteJwks(HOST_JWKS_URL),
    appSecret: config.GRADUALHQ_APP_SECRET,
    keyVersion: config.GRADUALHQ_KEY_VERSION,
    hostBaseUrl: config.HOST_BASE_URL,
    fetchImpl: overrides.hostFetch,
    projection: cachedProjection({
      async upsert(user) {
        await prisma.appUser.upsert({
          where: { Id: user.id },
          create: { Id: user.id, Email: user.email, FullName: user.fullName ?? user.email },
          update: { Email: user.email, ...(user.fullName ? { FullName: user.fullName } : {}) },
        });
      },
    }),
  });

  return {
    kit,
    idempotency: dbIdempotency,
    inbound: {
      appSecret: config.GRADUALHQ_APP_SECRET,
      keyVersion: config.GRADUALHQ_KEY_VERSION,
      nonces: dbNonces,
    },
    kanban: {
      cardStates: async (request) => cardStateResponseSchema.parse(await kit.relay(KANBAN, 'internal/cards/state', request)),
      actionSync: async (request) => cardActionSyncResponseSchema.parse(await kit.relay(KANBAN, 'internal/cards/action-sync', request)),
      goalCardStats: async (request) => goalCardStatsResponseSchema.parse(await kit.relay(KANBAN, 'internal/goals/card-stats', request)),
    },
    events: kit.events,
  };
}

let current: Services | null = null;

export function setServices(services: Services): void {
  current = services;
}

export function services(): Services {
  if (!current) throw new Error('Los servicios no se han inicializado (llama a buildApp primero)');
  return current;
}
