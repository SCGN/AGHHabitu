import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { errorHandler, eventsReceiverPlugin, registerCapabilityPolicy } from './platform';
import { config } from './config';
import { eventHandlers } from './events/handlers';
import { apiManualRoutes } from './modules/api-manual/api-manual.routes';
import { areaRoutes } from './modules/areas/areas.routes';
import { areaSnapshotRoutes } from './modules/area-snapshots/area-snapshots.routes';
import { goalRoutes } from './modules/goals/goals.routes';
import { growthExportRoutes } from './modules/growth-export/growth-export.routes';
import { habitRoutes } from './modules/habits/habits.routes';
import { insightsRoutes } from './modules/insights/insights.routes';
import { internalRoutes } from './modules/internal/internal.routes';
import { journalRoutes } from './modules/journal/journal.routes';
import { weeklyActionRoutes } from './modules/weekly-actions/weekly-actions.routes';
import { projectRoutes } from './modules/projects/projects.routes';
import { winRoutes } from './modules/wins/wins.routes';
import { xpRoutes } from './modules/xp/xp.routes';
import { habituCapabilityRules } from './shared/capability-policy';
import { prisma } from './shared/prisma';
import { ServiceOverrides, createServices, setServices } from './shared/services';

const ORG_PREFIX = '/api/v1/organizations/:orgSlug';

export async function buildApp(overrides: ServiceOverrides = {}): Promise<FastifyInstance> {
  const services = createServices(overrides);
  setServices(services);

  const app = Fastify({
    logger: config.NODE_ENV !== 'test' ? true : process.env.LOG_LEVEL ? { level: process.env.LOG_LEVEL } : false,
    trustProxy: config.TRUST_PROXY,
  });
  app.setErrorHandler(errorHandler);

  // Tabla de rutas registradas: el test guarda comprueba que todas figuran en el manual de la API.
  const registeredRoutes: { method: string; url: string }[] = [];
  app.addHook('onRoute', (route) => {
    for (const method of [route.method].flat()) if (method !== 'HEAD' && method !== 'OPTIONS') registeredRoutes.push({ method, url: route.url });
  });
  app.decorate('registeredRoutes', registeredRoutes);

  await app.register(cors, {
    origin: config.CORS_ORIGINS,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'X-Failover-App'],
  });

  await app.register(rateLimit, {
    max: config.NODE_ENV === 'test' ? 100000 : 500,
    timeWindow: '1 minute',
    allowList: (req) => req.url.includes('/health') || req.method === 'OPTIONS',
    keyGenerator: (req) => (req as { user?: { id: string } }).user?.id ?? req.ip,
  });

  // Health check para AGHFailover: cada backend responde con su propio nombre.
  app.get('/health', async () => ({ status: 'ok', app: 'GradualHQ Habitu', key: config.FAILOVER_APP_KEY }));
  app.get('/api/health', async (_request, reply) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { status: 'UP', database: 'CONNECTED', timestamp: new Date().toISOString() };
    } catch {
      return reply.status(500).send({ status: 'DOWN', database: 'DISCONNECTED', timestamp: new Date().toISOString() });
    }
  });

  registerCapabilityPolicy(app, { prefix: ORG_PREFIX, read: 'growth.view', rules: habituCapabilityRules });
  for (const routes of [apiManualRoutes, areaRoutes, areaSnapshotRoutes, goalRoutes, growthExportRoutes, habitRoutes, insightsRoutes, journalRoutes, projectRoutes, weeklyActionRoutes, winRoutes, xpRoutes]) {
    await app.register(routes, { prefix: ORG_PREFIX });
  }
  await app.register(internalRoutes);
  await app.register(eventsReceiverPlugin, {
    inbound: services.inbound,
    handlers: eventHandlers,
    store: services.idempotency,
    path: '/api/v1/internal/events',
  });

  return app;
}
