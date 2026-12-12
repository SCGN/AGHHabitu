import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createActiveDatabase, isConnectivityError } from './active-database';
import { swappableProxy } from './swappable-client';

const connection = (url: string) => ({ data: { cluster: 'GradualHQ', database: 'agh', activeNode: 'P1', url, ttl: 300 }, source: 'https://a.test', stale: false });

describe('isConnectivityError', () => {
  test('reconoce errores de conexión y de solo lectura de Prisma y PostgreSQL', () => {
    assert.equal(isConnectivityError({ code: 'P1001' }), true);
    assert.equal(isConnectivityError({ code: 'P1017' }), true);
    assert.equal(isConnectivityError({ code: 'ECONNREFUSED' }), true);
    assert.equal(isConnectivityError(new Error('cannot execute INSERT in a read-only transaction')), true);
    assert.equal(isConnectivityError(new Error("Can't reach database server at `host:5432`")), true);
  });

  test('ignora errores de negocio', () => {
    assert.equal(isConnectivityError({ code: 'P2002' }), false);
    assert.equal(isConnectivityError(new Error('Unique constraint failed')), false);
    assert.equal(isConnectivityError(undefined), false);
  });
});

describe('seguimiento de la base de datos activa', () => {
  const build = (urls: string[], initial = 'postgresql://p1') => {
    const state = { url: initial, applied: [] as string[], calls: 0 };
    let clock = 0;
    const db = createActiveDatabase({
      discovery: { databaseConnection: async () => connection(urls[Math.min(state.calls++, urls.length - 1)]) },
      currentUrl: () => state.url,
      apply: (url) => {
        state.url = url;
        state.applied.push(url);
      },
      now: () => clock,
      minRetryMs: 2000,
    });
    return { db, state, advance: (ms: number) => (clock += ms) };
  };

  test('si el nodo activo no cambia, no hace nada', async () => {
    const { db, state } = build(['postgresql://p1']);
    assert.equal(await db.refresh(), 'unchanged');
    assert.deepEqual(state.applied, []);
  });

  test('si AGHFailover entrega otro nodo, lo aplica', async () => {
    const { db, state } = build(['postgresql://p2']);
    assert.equal(await db.refresh(), 'switched');
    assert.deepEqual(state.applied, ['postgresql://p2']);
  });

  test('si Discovery no responde, mantiene la base actual', async () => {
    const warnings: string[] = [];
    const db = createActiveDatabase({
      discovery: { databaseConnection: async () => Promise.reject(new Error('sin red con clave-secreta')) },
      currentUrl: () => 'postgresql://p1',
      apply: () => assert.fail('no debe aplicar'),
      warn: (message) => warnings.push(message),
    });
    assert.equal(await db.refresh(), 'unavailable');
    assert.doesNotMatch(warnings.join(), /clave-secreta/);
  });

  test('las renovaciones simultáneas comparten una sola consulta', async () => {
    const { db, state } = build(['postgresql://p2']);
    await Promise.all([db.refresh(), db.refresh(), db.refresh()]);
    assert.equal(state.calls, 1);
  });

  test('un error de conexión provoca la renovación, con una separación mínima', async () => {
    const { db, state, advance } = build(['postgresql://p2', 'postgresql://p3']);
    await db.onError({ code: 'P1001' });
    assert.equal(state.url, 'postgresql://p2');
    await db.onError({ code: 'P1001' });
    assert.equal(state.calls, 1);
    advance(2500);
    await db.onError({ code: 'P1001' });
    assert.equal(state.url, 'postgresql://p3');
  });

  test('un error de solo lectura abre conexiones nuevas aunque el nodo no cambie, con separación mínima', async () => {
    let reconnects = 0;
    let clock = 0;
    const db = createActiveDatabase({
      discovery: { databaseConnection: async () => ({ data: { cluster: 'c', database: 'd', activeNode: 'n', url: 'postgresql://p1', ttl: 300 }, source: 's', stale: false }) },
      currentUrl: () => 'postgresql://p1',
      apply: () => assert.fail('el nodo no cambia'),
      reconnect: () => (reconnects += 1),
      now: () => clock,
    });
    const readOnly = Object.assign(new Error('cannot execute INSERT in a read-only transaction'), { code: '25006' });
    await db.onError(readOnly);
    clock += 3000;
    await db.onError(readOnly);
    assert.equal(reconnects, 1);
    clock += 16_000;
    await db.onError(readOnly);
    assert.equal(reconnects, 2);
  });

  test('un error de negocio no consulta a AGHFailover', async () => {
    const { db, state } = build(['postgresql://p2']);
    await db.onError(new Error('Unique constraint failed'));
    assert.equal(state.calls, 0);
  });
});

describe('cliente intercambiable', () => {
  test('delega en el cliente vigente, también tras cambiarlo', () => {
    const first = { name: 'uno', ping: function (this: { name: string }) { return this.name; } };
    const second = { name: 'dos', ping: first.ping };
    const holder = { current: first };
    const proxy = swappableProxy(holder);
    assert.equal(proxy.ping(), 'uno');
    holder.current = second;
    assert.equal(proxy.ping(), 'dos');
    assert.equal(proxy.name, 'dos');
  });
});

describe('credenciales de otro nodo', () => {
  test('28P01 y 3D000 vuelven a pedir las credenciales del nodo activo', async () => {
    for (const code of ['28P01', '3D000']) {
      let calls = 0;
      let applied = '';
      const database = createActiveDatabase({
        discovery: { databaseConnection: async () => { calls += 1; return { data: { cluster: 'c', database: 'd', activeNode: 'n', url: 'postgresql://nuevo/d', ttl: 300 }, source: 's', stale: false }; } },
        currentUrl: () => 'postgresql://viejo/d',
        apply: (url) => void (applied = url),
      });
      await database.onError(Object.assign(new Error('x'), { code }));
      assert.equal(calls, 1, code);
      assert.equal(applied, 'postgresql://nuevo/d');
    }
  });
});
