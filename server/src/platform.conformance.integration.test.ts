import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import Fastify from 'fastify';
import { registerCapabilityPolicy } from './platform';
import { EVENT_TYPES } from './platform/contracts';
import { signedHeadersV2 } from './platform/signature-v2';
import { TEST_APP_SECRET, deliverEvent, signJwt, signTestToken } from './test/platform-testing';
import { Harness, ORG, OTHER_ORG, bootstrap } from './test/harness';

/**
 * Suite de conformidad de la plataforma (R-5): mismos nombres de test en Kanban, Document y Habitu. Sin paquete
 * compartido, cada app reimplementa la integración con el host; estas garantías no pueden divergir entre ellas.
 */
const APP_KEY = 'gradualhq-habitu';
/** Lectura protegida de la app: se usa para comprobar la autenticación y el aislamiento por organización. */
const READ_PATH = '/areas';
const PROTECTED_READ = `/api/v1/organizations/${ORG.slug}${READ_PATH}`;
const READ_FOR_OTHER_ORG = `/api/v1/organizations/${OTHER_ORG.slug}${READ_PATH}`;

describe(`conformidad de plataforma: ${APP_KEY} (PostgreSQL real)`, () => {
  let h: Harness;
  const member = { userId: 'u-conformidad', role: 'member' };

  before(async () => {
    h = await bootstrap();
  });
  after(async () => {
    await h.stop();
  });
  beforeEach(async () => {
    h.host.state.down = false;
    (await import('./shared/services.js')).services().kit.access.clear();
  });

  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const claims = { sub: 'u1', email: 'u1@example.com', org: ORG.id, orgSlug: ORG.slug, role: 'admin', aud: APP_KEY };

  test('conformidad: token con otro aud → 401', async () => {
    const token = signTestToken(h.keys.privateKey, 'gradualhq-otra', { userId: 'u1', email: 'u1@example.com', orgId: ORG.id, orgSlug: ORG.slug, role: 'admin' });
    const res = await h.app.inject({ url: PROTECTED_READ, headers: bearer(token) });
    assert.equal(res.statusCode, 401);
    assert.equal(res.json().error.code, 'TOKEN_WRONG_AUDIENCE');
  });

  test('conformidad: token de un emisor heredado (flowbase) o firmado con HS256 → 401', async () => {
    const legacy = signJwt(h.keys.privateKey, { ...claims, iss: 'flowbase' });
    assert.equal((await h.app.inject({ url: PROTECTED_READ, headers: bearer(legacy) })).statusCode, 401);

    const unsigned = `${Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')}.${Buffer.from(
      JSON.stringify({ ...claims, iss: 'gradualhq', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 60 }),
    ).toString('base64url')}`;
    const forged = `${unsigned}.${createHmac('sha256', h.keys.publicKey).update(unsigned).digest('base64url')}`;
    assert.equal((await h.app.inject({ url: PROTECTED_READ, headers: bearer(forged) })).statusCode, 401);
  });

  test('conformidad: slug distinto del claim → 403', async () => {
    const res = await h.app.inject({ url: READ_FOR_OTHER_ORG, headers: h.auth({ userId: 'u1', role: 'admin' }) });
    assert.equal(res.statusCode, 403);
  });

  test('conformidad: host de permisos caído → 503', async () => {
    const { services } = await import('./shared/services.js');
    h.host.state.down = true;
    await assert.rejects(
      () => services().kit.access.resolve(ORG.id, member.userId, `project:${randomUUID()}`),
      (error: { statusCode?: number; code?: string }) => error.statusCode === 503 && error.code === 'ACCESS_HOST_UNAVAILABLE',
    );
  });

  test('conformidad: ruta de escritura sin capacidad → error de arranque', async () => {
    const app = Fastify();
    registerCapabilityPolicy(app, { prefix: '/api/v1/organizations/:orgSlug', read: 'x.view', rules: {} });
    assert.throws(() => app.post('/api/v1/organizations/:orgSlug/sin-regla', async () => ({})), /Ruta sin capacidad asignada/);
  });

  test('conformidad: evento del bus repetido → se procesa una vez', async () => {
    const id = `evt-${randomUUID()}`;
    const event = { type: EVENT_TYPES.userUpdated, orgId: ORG.id, payload: { userId: 'u-evento', email: 'e@example.com', fullName: 'E' }, id };
    assert.equal((await deliverEvent(h.app, event)).json().status, 'processed');
    assert.equal((await deliverEvent(h.app, event)).json().status, 'duplicate');
  });

  test('conformidad: solo el host puede firmar lo que entra; otra app con su propio secreto → 401', async () => {
    const path = '/api/v1/internal/events';
    const body = JSON.stringify({ id: `evt-${randomUUID()}`, type: EVENT_TYPES.userUpdated, orgId: ORG.id, occurredAt: new Date().toISOString(), payload: {} });
    const headers = signedHeadersV2(TEST_APP_SECRET, { appId: 'gradualhq-otra', keyVersion: 1, method: 'POST', path, body });
    const res = await h.app.inject({ method: 'POST', url: path, headers: { 'content-type': 'application/json', ...headers }, payload: body });
    assert.equal(res.statusCode, 401);
  });

  test('conformidad: la firma v1 retirada (secreto global, sin identidad de app) → 401', async () => {
    const path = '/api/v1/internal/events';
    const body = JSON.stringify({ id: `evt-${randomUUID()}`, type: EVENT_TYPES.userUpdated, orgId: ORG.id, occurredAt: new Date().toISOString(), payload: {} });
    const timestamp = String(Date.now());
    const signature = createHmac('sha256', TEST_APP_SECRET).update(`${timestamp}.${body}`).digest('hex');
    const headers = { 'content-type': 'application/json', 'x-gradualhq-timestamp': timestamp, 'x-gradualhq-signature': signature };
    assert.equal((await h.app.inject({ method: 'POST', url: path, headers, payload: body })).statusCode, 401);
  });

  test('conformidad: lo que la app envía al host va firmado v2 con su secreto (el host simulado lo verifica)', async () => {
    const { services } = await import('./shared/services.js');
    const projects = await services().kit.projects.list(ORG.id);
    assert.ok(Array.isArray(projects));
  });
});
