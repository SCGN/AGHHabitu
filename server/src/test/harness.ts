import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import Fastify, { FastifyInstance } from 'fastify';
import { EVENT_TYPES, type CardActionSyncRequest, type CardState } from '@gradualhq/contracts/schemas';
import { errorHandler, signedRoutesPlugin } from '@gradualhq/contracts/server';
import { TEST_EVENTS_SECRET, createFakeHost, deliverEvent, makeKeyPair, signTestToken, type TestIdentity } from '@gradualhq/contracts/testing';

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
    server.on('error', reject);
  });
}

export const ORG = { id: 'org-1', slug: 'acme' };
export const OTHER_ORG = { id: 'org-2', slug: 'otra' };

export interface FakeKanbanState {
  cards: Map<string, CardState>;
  archivedByGoal: Map<string, number>;
  actionSyncs: CardActionSyncRequest[];
  events: { type: string; orgId: string; payload: Record<string, unknown> }[];
  down: boolean;
}

/** GradualHQ Kanban simulado: rutas internas firmadas (/internal/cards/*, /internal/goals/card-stats) y buzón de eventos. */
function createFakeKanban(secret: string) {
  const state: FakeKanbanState = { cards: new Map(), archivedByGoal: new Map(), actionSyncs: [], events: [], down: false };
  const app: FastifyInstance = Fastify();
  app.setErrorHandler(errorHandler);
  void app.register(signedRoutesPlugin, {
    secret,
    routes: {
      '/api/v1/internal/cards/state': async (body) => ({
        cards: (body as { cardIds: string[] }).cardIds.flatMap((id) => (state.cards.has(id) ? [state.cards.get(id) as CardState] : [])),
      }),
      '/api/v1/internal/cards/action-sync': async (body) => {
        const request = body as CardActionSyncRequest;
        state.actionSyncs.push(request);
        return {
          card: state.cards.get(request.cardId) ?? null,
          subtasks: request.subtasks?.map((s, i) => ({ ...s, cardId: s.cardId ?? `sub-card-${i}` })),
        };
      },
      '/api/v1/internal/goals/card-stats': async (body) => ({
        stats: Object.fromEntries(
          (body as { goalIds: string[] }).goalIds.map((id) => [id, { archived: state.archivedByGoal.get(id) ?? 0, total: (state.archivedByGoal.get(id) ?? 0) + 1 }]),
        ),
      }),
      '/api/v1/internal/events': async (body) => {
        state.events.push(body as { type: string; orgId: string; payload: Record<string, unknown> });
        return { status: 'ok' };
      },
    },
  });
  const fetchImpl = (async (input: string, init: RequestInit) => {
    if (state.down) throw new Error('ECONNREFUSED');
    await app.ready();
    const res = await app.inject({
      method: (init.method ?? 'POST') as 'POST',
      url: new URL(input).pathname,
      headers: init.headers as Record<string, string>,
      payload: init.body as string,
    });
    return new Response(res.body, { status: res.statusCode });
  }) as typeof fetch;
  return { app, state, fetchImpl };
}

export interface Harness {
  app: FastifyInstance;
  prisma: typeof import('../shared/prisma.js').prisma;
  host: ReturnType<typeof createFakeHost>;
  kanban: ReturnType<typeof createFakeKanban>;
  keys: { publicKey: string; privateKey: string };
  auth(who: Partial<TestIdentity> & { userId: string }): { authorization: string };
  seedProject(projectId: string, orgId?: string, name?: string): Promise<void>;
  event(type: string, payload: Record<string, unknown>, orgId?: string, id?: string): Promise<{ statusCode: number; body: string }>;
  /** Espera a que se entreguen los eventos emitidos en segundo plano. */
  flushEvents(): Promise<void>;
  stop(): Promise<void>;
}

export async function bootstrap(): Promise<Harness> {
  const keys = makeKeyPair();
  const port = await freePort();
  const databaseDir = mkdtempSync(path.join(tmpdir(), 'gradualhq-habitu-pg-'));
  const pg = new EmbeddedPostgres({ databaseDir, user: 'postgres', password: 'test', port, persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => undefined, onError: () => undefined });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('gradualhq_habitu_test');

  const client = pg.getPgClient('gradualhq_habitu_test');
  await client.connect();
  const migrationsDir = path.join(__dirname, '../../prisma/migrations');
  for (const dir of readdirSync(migrationsDir).filter((d) => /^\d/.test(d)).sort()) {
    await client.query(readFileSync(path.join(migrationsDir, dir, 'migration.sql'), 'utf8'));
  }
  await client.end();

  Object.assign(process.env, {
    NODE_ENV: 'test',
    FAILOVER_APP_KEY: 'gradualhq-habitu',
    DATABASE_URL: `postgresql://postgres:test@127.0.0.1:${port}/gradualhq_habitu_test?schema=public`,
    JWT_PUBLIC_KEY: keys.publicKey,
    GRADUALHQ_EVENTS_SECRET: TEST_EVENTS_SECRET,
    HOST_BASE_URL: 'http://host.test',
    PEER_KANBAN_URL: 'http://kanban.test/api/v1',
  });

  const host = createFakeHost();
  const kanban = createFakeKanban(TEST_EVENTS_SECRET);
  const { buildApp } = await import('../app.js');
  const { prisma } = await import('../shared/prisma.js');
  const app = await buildApp({
    hostFetch: host.fetchImpl,
    peerFetch: kanban.fetchImpl,
    eventsFetch: async (url, init) => {
      const res = await kanban.fetchImpl(url, init as RequestInit);
      return { status: res.status, ok: res.ok };
    },
  });
  await app.ready();

  const event: Harness['event'] = (type, payload, orgId = ORG.id, id) => deliverEvent(app, TEST_EVENTS_SECRET, { type, orgId, payload, id });

  return {
    app,
    prisma,
    host,
    kanban,
    keys,
    auth: (who) => ({
      authorization: `Bearer ${signTestToken(keys.privateKey, 'gradualhq-habitu', { email: `${who.userId}@example.com`, orgId: ORG.id, orgSlug: ORG.slug, role: 'member', ...who })}`,
    }),
    async seedProject(projectId, orgId = ORG.id, name = `Proyecto ${projectId}`) {
      const res = await event(EVENT_TYPES.projectUpserted, { projectId, orgId, name, slug: projectId, prefix: 'PRJ' }, orgId);
      if (res.statusCode !== 200) throw new Error(`seedProject falló: ${res.body}`);
    },
    event,
    flushEvents: async () => (await import('../shared/services.js')).services().events.flush(),
    async stop() {
      await app.close();
      await prisma.$disconnect();
      await pg.stop();
      rmSync(databaseDir, { recursive: true, force: true });
    },
  };
}
