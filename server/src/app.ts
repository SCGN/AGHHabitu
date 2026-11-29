import { failoverStatusRoutes } from './modules/failover/failover-status.routes';
import { databaseFailover } from './shared/database-failover';
import { createDiscoveryClient, createRemoteOrigins, failoverSettings, isFailoverEnabled, type RemoteOrigins } from './shared/failover';
import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import cookie from '@fastify/cookie';
import { errorHandler, eventsReceiverPlugin, registerCapabilityPolicy } from './platform';
import { APP_KEY, config } from './config';
import { createAccountsService } from './modules/iam/accounts.service';
import { createGoogleVerifier } from './modules/iam/google';
import { createGoogleAuthService } from './modules/iam/google-auth.service';
import { createHostHandoffService } from './modules/iam/host-handoff.service';
import { createIamService } from './modules/iam/iam.service';
import { iamRoutes } from './modules/iam/iam.routes';
import { consoleMailer } from './modules/iam/mailer';
import { createMfaService } from './modules/iam/mfa.service';
import { createPrivacyService, setPrivacyService } from './modules/iam/privacy.service';
import { isPwnedPassword } from './modules/iam/pwned';
import { createSmtpMailer } from './modules/iam/smtp-mailer';
import { googleSecretResolver, infisicalSmtpPassword, smtpFrom } from './modules/iam/smtp-config';
import { createAccessTokenSigner } from './modules/iam/tokens';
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

let remoteOrigins: RemoteOrigins | null = null;

/** Orígenes publicados por AGHFailover; solo con FAILOVER_CORS_SYNC activo. Se expone para los tests. */
export function useRemoteOrigins(source: RemoteOrigins | null) {
  remoteOrigins?.stop();
  remoteOrigins = source;
}

/** Orígenes configurados en local más los publicados por AGHFailover. */
export const isAllowedOrigin = (origin: string): boolean => config.CORS_ORIGINS.includes(origin) || remoteOrigins?.current().has(origin) === true;

function startRemoteOrigins(app: FastifyInstance) {
  const settings = failoverSettings();
  if (!settings.corsSync || !isFailoverEnabled(settings)) return;
  const source = createRemoteOrigins({
    discovery: createDiscoveryClient(settings),
    onRejected: (count) => app.log.warn({ count }, 'cors_origins_rejected'),
    onError: (error) => app.log.warn({ err: error instanceof Error ? error.message : 'error' }, 'cors_origins_refresh_failed'),
  });
  useRemoteOrigins(source);
  source.start();
  void source.refresh();
  app.addHook('onClose', async () => useRemoteOrigins(null));
}

export async function buildApp(overrides: ServiceOverrides = {}): Promise<FastifyInstance> {
  const signer = await createAccessTokenSigner({ issuer: config.IAM_ISSUER, audience: APP_KEY, privateKeyPem: config.IAM_JWT_PRIVATE_KEY });
  const services = createServices({ ...overrides, localIssuer: { issuer: signer.issuer, keys: signer.keys } });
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

  startRemoteOrigins(app);
  await app.register(cors, {
    origin: (origin, cb) => cb(null, origin ? isAllowedOrigin(origin) : false),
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
  app.get('/health', async () => ({ status: 'ok', app: 'AGHHabitu', key: config.FAILOVER_APP_KEY }));

  // Salud profunda: AGHFailover la usa como HealthUrl para no enviar tráfico a un nodo sin acceso a la base de datos.
  app.get('/health/ready', async (_request, reply) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', app: 'AGHHabitu', key: config.FAILOVER_APP_KEY, database: 'connected' };
    } catch (error) {
      app.log.error(error);
      return reply.status(503).send({ status: 'unavailable', app: 'AGHHabitu', key: config.FAILOVER_APP_KEY, database: 'disconnected' });
    }
  });

  // Si la base de datos activa deja de responder, se vuelve a preguntar a AGHFailover cuál es el nodo vigente.
  app.addHook('onError', async (_request, _reply, error) => {
    await databaseFailover?.onError(error);
  });

  // Con la cookie SameSite=None una web ajena podría enviarla: las escrituras de acceso solo se aceptan desde los orígenes permitidos.
  if (config.COOKIE_SAMESITE === 'none') {
    app.addHook('onRequest', async (request, reply) => {
      const { origin } = request.headers;
      const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
      if (origin && unsafe && request.url.startsWith('/api/v1/auth/') && !isAllowedOrigin(origin)) {
        return reply.status(403).send({ success: false, error: { code: 'ORIGIN_NOT_ALLOWED', message: 'Origen no permitido', statusCode: 403 } });
      }
    });
  }
  app.get('/api/health', async (_request, reply) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { status: 'UP', database: 'CONNECTED', timestamp: new Date().toISOString() };
    } catch {
      return reply.status(500).send({ status: 'DOWN', database: 'DISCONNECTED', timestamp: new Date().toISOString() });
    }
  });

  const smtpPassword = infisicalSmtpPassword();
  const mailer =
    overrides.mailer ??
    (config.SMTP_HOST
      ? createSmtpMailer({ host: config.SMTP_HOST, port: config.SMTP_PORT, secure: config.SMTP_SECURE, user: config.SMTP_USER, pass: config.SMTP_PASSWORD, resolvePassword: smtpPassword, from: smtpFrom() })
      : consoleMailer);
  const mfaService = createMfaService({ prisma, encryptionKey: config.GRADUALHQ_APP_SECRET });
  const iamService = createIamService({
    mfa: mfaService,
    challengeSecret: `${config.GRADUALHQ_APP_SECRET}|mfa-challenge`,
    prisma,
    signer,
    mailer,
    isPwned: config.IAM_PWNED_CHECK && config.NODE_ENV !== 'test' ? (password) => isPwnedPassword(password) : undefined,
    appUrl: config.IAM_APP_URL,
    ownerEmail: config.IAM_OWNER_EMAIL,
    ipPepper: config.IAM_IP_PEPPER,
  });
  const googleSecret = googleSecretResolver();
  const google =
    overrides.googleVerifier || (config.GOOGLE_CLIENT_ID && googleSecret)
      ? {
          clientId: config.GOOGLE_CLIENT_ID ?? 'cliente-de-pruebas',
          service: createGoogleAuthService({
            prisma,
            verifier: overrides.googleVerifier ?? createGoogleVerifier({ clientId: config.GOOGLE_CLIENT_ID!, resolveSecret: googleSecret! }),
            startSession: (userId, remember, context) => iamService.startSessionFor(userId, remember, context),
          }),
        }
      : undefined;
  const hostHandoff = config.HOST_BASE_URL
    ? createHostHandoffService({
        prisma,
        redeem: (code) => services.kit.handoff.redeem(code),
        startSession: (userId, remember, context, options) => iamService.startSessionFor(userId, remember, context, options),
      })
    : undefined;
  /** Cabeceras de seguridad; las respuestas de acceso (sesión, tokens, datos personales) nunca se cachean. */
  app.addHook('onSend', async (request, reply) => {
    reply.header('x-content-type-options', 'nosniff').header('x-frame-options', 'DENY').header('referrer-policy', 'no-referrer');
    if (config.NODE_ENV === 'production') reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
    if (request.url.startsWith('/api/v1/auth/') || request.url.startsWith('/api/v1/accounts/')) reply.header('cache-control', 'no-store');
  });
  app.get('/.well-known/jwks.json', async () => signer.jwks());
  const privacyService = createPrivacyService({
    prisma,
    /** La autoría apunta a la proyección del usuario: se conserva el contenido, no la identidad. */
    anonymizeProjection: async (userId) => {
      await prisma.appUser.updateMany({ where: { Id: userId }, data: { Email: `eliminado-${userId}@invalid`, FullName: 'Usuario eliminado', AvatarUrl: null } });
    },
  });
  setPrivacyService(privacyService);
  const accountsService = createAccountsService({ prisma, mailer, appUrl: config.IAM_APP_URL });
  await app.register(cookie);
  await app.register(iamRoutes, { prefix: '/api/v1', service: iamService, google, hostHandoff, accounts: accountsService, mfa: mfaService, privacy: privacyService, signer, audience: APP_KEY, secureCookies: config.NODE_ENV === 'production', cookieSameSite: config.COOKIE_SAMESITE, rateLimitFactor: config.NODE_ENV === 'test' ? 1000 : 1 });
  await app.register(failoverStatusRoutes, { prefix: '/api/v1/admin/failover-status', signer, audience: APP_KEY });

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
