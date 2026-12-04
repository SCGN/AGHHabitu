import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppError } from '../../platform/errors';
import { HostCallError, createHostClient } from '../../platform/host-client';
import { createHostHandoffService } from './host-handoff.service';

const context = { ip: '127.0.0.1', userAgent: 'test' } as never;

async function failureOf(error: unknown): Promise<AppError> {
  const service = createHostHandoffService({ prisma: {} as never, redeem: async () => Promise.reject(error), startSession: async () => Promise.reject(new Error('no debe llegar')) });
  const result = await service.login({ code: 'c'.repeat(30), remember: false }, context).then(() => null, (e: unknown) => e);
  assert.ok(result instanceof AppError, String(result));
  return result;
}

test('el host dice que el código no vale → 401 HANDOFF_INVALID (caducado o ya usado)', async () => {
  const error = await failureOf(new HostCallError('HTTP 401', 401, 'HANDOFF_INVALID'));
  assert.equal(error.statusCode, 401);
  assert.equal(error.code, 'HANDOFF_INVALID');
});

test('el host rechaza la firma de la app (GRADUALHQ_APP_SECRET mal) → 503 HOST_REJECTED_APP, no «caducado»', async () => {
  const error = await failureOf(new HostCallError('HTTP 401', 401, 'INTERNAL_SIGNATURE_INVALID'));
  assert.equal(error.statusCode, 503);
  assert.equal(error.code, 'HOST_REJECTED_APP');
});

test('una URL del host equivocada (404 de un proxy, sin código) → 503 HOST_UNAVAILABLE, no «caducado»', async () => {
  const error = await failureOf(new HostCallError('HTTP 404', 404));
  assert.equal(error.statusCode, 503);
  assert.equal(error.code, 'HOST_UNAVAILABLE');
});

test('host caído o sin red → 503 HOST_UNAVAILABLE', async () => {
  assert.equal((await failureOf(new HostCallError('fetch failed'))).code, 'HOST_UNAVAILABLE');
  assert.equal((await failureOf(new HostCallError('HTTP 502', 502))).code, 'HOST_UNAVAILABLE');
});

test('app no activada en la organización → 403 con el código del host', async () => {
  const error = await failureOf(new HostCallError('HTTP 403', 403, 'APP_NOT_ACTIVE_FOR_ORG'));
  assert.equal(error.statusCode, 403);
  assert.equal(error.code, 'APP_NOT_ACTIVE_FOR_ORG');
});

test('el cliente del host conserva el código de error del cuerpo JSON y tolera cuerpos que no son JSON', async () => {
  const call = (res: Response) => createHostClient({ hostBaseUrl: 'https://host.test', appKey: 'app', appSecret: 's'.repeat(40), keyVersion: 1, fetchImpl: async () => res }).post('/internal/x', {}).then(
    () => assert.fail('debía fallar'),
    (e: unknown) => e as HostCallError,
  );
  const withCode = await call(new Response(JSON.stringify({ error: { code: 'HANDOFF_INVALID' } }), { status: 401 }));
  assert.equal(withCode.status, 401);
  assert.equal(withCode.code, 'HANDOFF_INVALID');
  const html = await call(new Response('<html>404</html>', { status: 404 }));
  assert.equal(html.status, 404);
  assert.equal(html.code, undefined);
});
