import {
  HttpEventPublisher,
  cachedProjection,
  createPeerClient,
  createSatelliteKit,
  type IdempotencyStore,
  type SatelliteKit,
} from '@gradualhq/contracts/server';
import {
  EVENT_TYPES,
  cardActionSyncResponseSchema,
  cardStateResponseSchema,
  goalCardStatsResponseSchema,
  type CardActionSyncRequest,
  type CardActionSyncResponse,
  type CardStateRequest,
  type CardStateResponse,
  type GoalCardStatsRequest,
  type GoalCardStatsResponse,
} from '@gradualhq/contracts/schemas';
import { APP_KEY, config } from '../config';
import { prisma } from './prisma';

/** GradualHQ Kanban visto desde Habitu: comandos y consultas por rutas internas firmadas. Todas pueden fallar; quien llama degrada. */
export interface KanbanPeer {
  cardStates(request: CardStateRequest): Promise<CardStateResponse>;
  actionSync(request: CardActionSyncRequest): Promise<CardActionSyncResponse>;
  goalCardStats(request: GoalCardStatsRequest): Promise<GoalCardStatsResponse>;
}

export interface Services {
  kit: SatelliteKit;
  idempotency: IdempotencyStore;
  /** null si Kanban no está instalado (PEER_KANBAN_URL vacío). */
  kanban: KanbanPeer | null;
  events: HttpEventPublisher;
}

export interface ServiceOverrides {
  hostFetch?: typeof fetch;
  peerFetch?: typeof fetch;
  eventsFetch?: ConstructorParameters<typeof HttpEventPublisher>[0]['fetchImpl'];
}

const dbIdempotency: IdempotencyStore = {
  async claim(eventId) {
    try {
      await prisma.processedEvent.create({ data: { EventId: eventId } });
      return true;
    } catch {
      return false;
    }
  },
};

export function createServices(overrides: ServiceOverrides = {}): Services {
  const peerUrl = config.PEER_KANBAN_URL?.replace(/\/+$/, '');
  const peer = peerUrl ? createPeerClient({ baseUrl: `${peerUrl}/`, secret: config.GRADUALHQ_EVENTS_SECRET, fetchImpl: overrides.peerFetch }) : null;

  return {
    kit: createSatelliteKit({
      appKey: APP_KEY,
      publicKey: config.JWT_PUBLIC_KEY,
      eventsSecret: config.GRADUALHQ_EVENTS_SECRET,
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
    }),
    idempotency: dbIdempotency,
    kanban: peer && {
      cardStates: async (request) => cardStateResponseSchema.parse(await peer.post('internal/cards/state', request)),
      actionSync: async (request) => cardActionSyncResponseSchema.parse(await peer.post('internal/cards/action-sync', request)),
      goalCardStats: async (request) => goalCardStatsResponseSchema.parse(await peer.post('internal/goals/card-stats', request)),
    },
    events: new HttpEventPublisher({
      secret: config.GRADUALHQ_EVENTS_SECRET,
      subscribers: (type) => (peerUrl && (type === EVENT_TYPES.goalDeleted || type === EVENT_TYPES.goalUpserted) ? [`${peerUrl}/internal/events`] : []),
      fetchImpl: overrides.eventsFetch,
    }),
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
