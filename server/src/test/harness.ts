import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import type { FastifyInstance } from 'fastify';
import { defaultCapabilities, implicitAppRole } from '../platform/contracts';
import { EVENT_TYPES, type CardActionSyncRequest, type CardState, type EventEnvelope } from '../platform/contracts';
import { TEST_APP_SECRET, createFakeHost, deliverEvent, makeKeyPair, signTestToken, testJwks, type TestIdentity } from './platform-testing';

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
  /** Eventos que Habitu publica en el bus del host (el host los entrega a Kanban). */
  events: EventEnvelope[];
  down: boolean;
}

/** AGHKanban simulado detrás del relay del host (/internal/cards/*, /internal/goals/card-stats). */
function createFakeKanban(host: ReturnType<typeof createFakeHost>) {
  const state: FakeKanbanState = { cards: new Map(), archivedByGoal: new Map(), actionSyncs: [], events: host.state.published, down: false };
  const routes: Record<string, (body: Record<string, unknown>) => unknown> = {
    'internal/cards/state': (body) => ({
      cards: (body['cardIds'] as string[]).flatMap((id) => (state.cards.has(id) ? [state.cards.get(id) as CardState] : [])),
    }),
    'internal/cards/action-sync': (body) => {
      const request = body as unknown as CardActionSyncRequest;
      state.actionSyncs.push(request);
      return {
        card: state.cards.get(request.cardId) ?? null,
        subtasks: request.subtasks?.map((s, i) => ({ ...s, cardId: s.cardId ?? `sub-card-${i}` })),
      };
    },
    'internal/goals/card-stats': (body) => ({
      stats: Object.fromEntries(
        (body['goalIds'] as string[]).map((id) => [id, { archived: state.archivedByGoal.get(id) ?? 0, total: (state.archivedByGoal.get(id) ?? 0) + 1 }]),
      ),
    }),
  };
  host.state.peers.set('gradualhq-kanban', async (path, body) => {
    if (state.down) throw new Error('ECONNREFUSED');
    const route = routes[path];
    if (!route) throw new Error(`Ruta de Kanban no simulada: ${path}`);
    return route(body);
  });
  return { state };
}

export interface Harness {
  /** Correos que la identidad propia habría enviado. */
  mailer: { sent: { to: string; subject: string; text: string }[] };
  /** Cuentas de Google simuladas: código OAuth → perfil. Un código desconocido es inválido. */
  googleProfiles: Map<string, { subject: string; email: string; emailVerified: boolean; name?: string }>;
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

/** `hostless`: sin HOST_BASE_URL (solo identidad propia), como en producción sin GradualHQ conectado. */
export async function bootstrap(options: { hostless?: boolean } = {}): Promise<Harness> {
  const keys = makeKeyPair();
  const port = await freePort();
  const databaseDir = mkdtempSync(path.join(tmpdir(), 'agh-habitu-pg-'));
  const pg = new EmbeddedPostgres({ databaseDir, user: 'postgres', password: 'test', port, persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => undefined, onError: () => undefined });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('agh_habitu_test');

  const client = pg.getPgClient('agh_habitu_test');
  await client.connect();
  const migrationsDir = path.join(__dirname, '../../prisma/migrations');
  for (const dir of readdirSync(migrationsDir).filter((d) => /^\d/.test(d)).sort()) {
    await client.query(readFileSync(path.join(migrationsDir, dir, 'migration.sql'), 'utf8'));
  }
  await client.end();

  Object.assign(process.env, {
    NODE_ENV: 'test',
    FAILOVER_APP_KEY: 'gradualhq-habitu',
    FAILOVER_PROXY_URL: '',
    FAILOVER_DISCOVERY_URLS: '',
    FAILOVER_DB_CLUSTER: '',
    FAILOVER_SERVICE_TOKEN: '',
    OUTBOX_DIR: mkdtempSync(path.join(tmpdir(), 'gradualhq-outbox-')),
    DATABASE_URL: `postgresql://postgres:test@127.0.0.1:${port}/agh_habitu_test?schema=public`,
    GRADUALHQ_APP_SECRET: TEST_APP_SECRET,
    HOST_BASE_URL: options.hostless ? '' : 'http://host.test',
  });

  const host = createFakeHost('gradualhq-habitu');
  const kanban = createFakeKanban(host);
  const { buildApp } = await import('../app.js');
  const { stopAuditOutbox } = await import('../shared/audit-outbox.js');
  const { prisma } = await import('../shared/prisma.js');
  const { createMemoryMailer } = await import('../modules/iam/mailer.js');
  const mailer = createMemoryMailer();
  const googleProfiles: Harness['googleProfiles'] = new Map();
  const app = await buildApp({
    hostFetch: host.fetchImpl,
    jwks: testJwks(keys.publicKey),
    mailer,
    googleVerifier: {
      verifyCode: async (code) => {
        const profile = googleProfiles.get(code);
        if (!profile) throw Object.assign(new Error('Código de Google inválido'), { code: 'GOOGLE_INVALID', statusCode: 401 });
        return profile;
      },
    },
  });
  await app.ready();

  const event: Harness['event'] = (type, payload, orgId = ORG.id, id) => deliverEvent(app, { type, orgId, payload, id });

  return {
    app,
    prisma,
    host,
    mailer,
    googleProfiles,
    kanban,
    keys,
    auth: (who) => ({
      authorization: `Bearer ${signTestToken(keys.privateKey, 'gradualhq-habitu', { email: `${who.userId}@example.com`, orgId: ORG.id, orgSlug: ORG.slug, role: 'member', ...who, caps: who.caps ?? defaultCapabilities('gradualhq-habitu', implicitAppRole(who.role ?? 'member')) })}`,
    }),
    async seedProject(projectId, orgId = ORG.id, name = `Proyecto ${projectId}`) {
      const res = await event(EVENT_TYPES.projectUpserted, { projectId, orgId, name, slug: projectId, prefix: 'PRJ' }, orgId);
      if (res.statusCode !== 200) throw new Error(`seedProject falló: ${res.body}`);
    },
    event,
    flushEvents: async () => (await import('../shared/services.js')).services().events.flush(),
    async stop() {
      await app.close();
      stopAuditOutbox();
      await prisma.$disconnect();
      await pg.stop();
      rmSync(databaseDir, { recursive: true, force: true });
    },
  };
}
