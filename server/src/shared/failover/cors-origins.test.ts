import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { MAX_REMOTE_ORIGINS, createRemoteOrigins, sanitizeRemoteOrigins } from './cors-origins';
import type { ActiveServerInfo } from './discovery-client';

const info = (corsOrigins?: unknown): { data: ActiveServerInfo; source: string; stale: boolean } => ({
  data: { app: 'a', activeServerId: '1', serverName: 'N', baseUrl: 'https://n.test', host: 'n.test', port: 443, servers: [], corsOrigins: corsOrigins as string[] },
  source: 'https://proxy.test',
  stale: false,
});

describe('sanitizeRemoteOrigins', () => {
  test('acepta https con o sin puerto y normaliza mayúsculas y barra final', () => {
    const { accepted, rejected } = sanitizeRemoteOrigins(['https://Web.test/', 'https://app.test:8443', 'https://web.test']);
    assert.deepEqual(accepted, ['https://web.test', 'https://app.test:8443']);
    assert.equal(rejected, 0);
  });

  test('descarta comodines, http, rutas, credenciales, null y tipos ajenos', () => {
    const bad = ['*', 'null', 'http://web.test', 'https://web.test/ruta', 'https://u:p@web.test', 'https://', 'web.test', 42, null, ''];
    const { accepted, rejected } = sanitizeRemoteOrigins(bad);
    assert.deepEqual(accepted, []);
    assert.equal(rejected, bad.length);
  });

  test('limita la cantidad de orígenes aceptados', () => {
    const many = Array.from({ length: MAX_REMOTE_ORIGINS + 5 }, (_, i) => `https://s${i}.test`);
    const { accepted, rejected } = sanitizeRemoteOrigins(many);
    assert.equal(accepted.length, MAX_REMOTE_ORIGINS);
    assert.equal(rejected, 5);
  });

  test('un valor que no es lista no aporta nada', () => {
    assert.deepEqual(sanitizeRemoteOrigins('https://web.test'), { accepted: [], rejected: 0 });
  });
});

describe('createRemoteOrigins', () => {
  test('arranca vacío y tras refrescar publica los orígenes válidos', async () => {
    const rejections: number[] = [];
    const remote = createRemoteOrigins({ discovery: { activeServer: async () => info(['https://web.test', '*']) }, onRejected: (n) => rejections.push(n) });
    assert.equal(remote.current().size, 0);
    await remote.refresh();
    assert.deepEqual([...remote.current()], ['https://web.test']);
    assert.deepEqual(rejections, [1]);
  });

  test('si Discovery falla conserva el último valor bueno y avisa', async () => {
    let fail = false;
    const errors: unknown[] = [];
    const remote = createRemoteOrigins({
      discovery: { activeServer: async () => { if (fail) throw new Error('caído'); return info(['https://web.test']); } },
      onError: (e) => errors.push(e),
    });
    await remote.refresh();
    fail = true;
    await remote.refresh();
    assert.deepEqual([...remote.current()], ['https://web.test']);
    assert.equal(errors.length, 1);
  });

  test('un AGHFailover antiguo sin el campo no vacía la lista', async () => {
    let withField = true;
    const remote = createRemoteOrigins({ discovery: { activeServer: async () => info(withField ? ['https://web.test'] : undefined) } });
    await remote.refresh();
    withField = false;
    await remote.refresh();
    assert.deepEqual([...remote.current()], ['https://web.test']);
  });

  test('un origen retirado en AGHFailover deja de publicarse', async () => {
    let list = ['https://a.test', 'https://b.test'];
    const remote = createRemoteOrigins({ discovery: { activeServer: async () => info(list) } });
    await remote.refresh();
    list = ['https://a.test'];
    await remote.refresh();
    assert.deepEqual([...remote.current()], ['https://a.test']);
  });

  test('start y stop no dejan temporizadores vivos', () => {
    const remote = createRemoteOrigins({ discovery: { activeServer: async () => info([]) }, intervalMs: 10 });
    remote.start();
    remote.start();
    remote.stop();
  });
});
