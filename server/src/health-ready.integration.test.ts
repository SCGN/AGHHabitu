import assert from 'node:assert/strict';
import { after, before, describe, mock, test } from 'node:test';
import { Harness, bootstrap } from './test/harness';

describe('salud: /health y /health/ready (integración con PostgreSQL real)', () => {
  let h: Harness;
  before(async () => {
    h = await bootstrap();
  });
  after(async () => {
    await h.stop();
  });

  test('/health responde 200 sin consultar la base de datos', async () => {
    const queryRaw = mock.method(h.prisma, '$queryRaw', async () => {
      throw new Error('la base de datos no debe consultarse');
    });
    const res = await h.app.inject({ method: 'GET', url: '/health' });
    queryRaw.mock.restore();
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().status, 'ok');
  });

  test('/health/ready responde 200 con la base de datos accesible', async () => {
    const res = await h.app.inject({ method: 'GET', url: '/health/ready' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().database, 'connected');
    assert.equal(res.json().app, 'AGHHabitu');
  });

  test('/health/ready responde 503 cuando la base de datos falla', async () => {
    const queryRaw = mock.method(h.prisma, '$queryRaw', async () => {
      throw new Error('connection refused');
    });
    const res = await h.app.inject({ method: 'GET', url: '/health/ready' });
    queryRaw.mock.restore();
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().database, 'disconnected');
  });
});
