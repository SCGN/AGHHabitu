import { failoverHeaders, withFailoverHeader } from './failover/failover-fetch';
import type { FastifyRequest } from 'fastify';
import type { JWTVerifyGetKey } from 'jose';
import {
  bearerToken,
  cachedProjection,
  claimedIssuer,
  createRequireOrg,
  createSatelliteKit,
  createStandaloneKit,
  remoteJwks,
  UnauthorizedError,
  verifyAppToken,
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
import { capabilitiesOfRole } from '../modules/iam/iam.service';
import type { GoogleVerifier } from '../modules/iam/google';
import type { Mailer } from '../modules/iam/mailer';
import type { AppTokenClaims } from '../platform/contracts';
import { prisma } from './prisma';

/** AGHKanban visto desde Habitu: comandos y consultas a través del relay del host. Todas pueden fallar; quien llama degrada. */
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
  /** Claves públicas con las que se verifican los tokens del host (tests: JWKS local). */
  jwks?: JWTVerifyGetKey;
  /** Emisor propio de esta aplicación (identidad propia): nombre y claves públicas con las que se verifican sus tokens. */
  localIssuer?: { issuer: string; keys: JWTVerifyGetKey };
  /** Salida de correo de la identidad propia (tests: captura en memoria). */
  mailer?: Mailer;
  /** Verificador del acceso con Google (tests: sin red). */
  googleVerifier?: GoogleVerifier;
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

/** La identidad propia manda sobre el token: usuario activo, cuenta activa y rol vigente se leen de la base en cada petición. */
async function confirmLocalClaims(claims: AppTokenClaims): Promise<AppTokenClaims> {
  const user = await prisma.iamUser.findUnique({ where: { Id: claims.sub }, select: { Status: true, DeletedAt: true, IsOwner: true } });
  if (!user || user.Status !== 'active' || user.DeletedAt) throw new UnauthorizedError('Sesión no válida', 'TOKEN_INVALID');
  if (!claims.org) return claims;
  const member = await prisma.iamAccountMember.findUnique({
    where: { AccountId_UserId: { AccountId: claims.org, UserId: claims.sub } },
    select: { Role: true, RemovedAt: true, Account: { select: { Status: true } } },
  });
  if (!member || member.RemovedAt || member.Account.Status !== 'active') throw new UnauthorizedError('Sesión no válida', 'TOKEN_INVALID');
  const role = user.IsOwner ? 'owner' : member.Role;
  return { ...claims, role, caps: capabilitiesOfRole(role) };
}

const userProjection = cachedProjection({
  async upsert(user) {
    await prisma.appUser.upsert({
      where: { Id: user.id },
      create: { Id: user.id, Email: user.email, FullName: user.fullName ?? user.email },
      update: { Email: user.email, ...(user.fullName ? { FullName: user.fullName } : {}) },
    });
  },
});

/** `fetch` hacia el host con la clave de AGHFailover cuando GradualHQ está tras el proxy; sin clave, el `fetch` de siempre. */
const hostFailoverFetch = (): typeof fetch | undefined => (config.HOST_FAILOVER_APP_KEY ? withFailoverHeader(fetch, config.HOST_FAILOVER_APP_KEY) : undefined);

export function createServices(overrides: ServiceOverrides = {}): Services {
  // Sin host configurado solo hay identidad propia; con host se siguen aceptando sus tokens y hablando con él por API.
  const hostKit = config.HOST_BASE_URL
    ? createSatelliteKit({
        appKey: APP_KEY,
        keys: overrides.jwks ?? remoteJwks(HOST_JWKS_URL!, failoverHeaders(config.HOST_FAILOVER_APP_KEY)),
        appSecret: config.GRADUALHQ_APP_SECRET,
        keyVersion: config.GRADUALHQ_KEY_VERSION,
        hostBaseUrl: config.HOST_BASE_URL,
        fetchImpl: overrides.hostFetch ?? hostFailoverFetch(),
        projection: userProjection,
      })
    : undefined;
  const local = overrides.localIssuer;
  async function authenticate(request: FastifyRequest): Promise<void> {
    const token = bearerToken(request);
    if (token && local && claimedIssuer(token) === local.issuer) {
      const claims = await confirmLocalClaims(await verifyAppToken(token, local.keys, APP_KEY, local.issuer));
      await userProjection.upsert({ id: claims.sub, email: claims.email, fullName: claims.name });
      request.auth = claims;
      request.user = { id: claims.sub, email: claims.email };
      request.local = true;
      return;
    }
    if (!hostKit) throw new UnauthorizedError(token ? 'Token JWT inválido o malformado' : 'Se requiere un token de autenticación en el header Authorization: Bearer <token>', token ? 'TOKEN_INVALID' : undefined);
    return hostKit.authenticate(request);
  }
  const kit: SatelliteKit = { ...(hostKit ?? createStandaloneKit()), authenticate, requireOrg: createRequireOrg() };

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
