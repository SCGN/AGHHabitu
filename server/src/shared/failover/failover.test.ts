import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DiscoveryUnavailableError, createDiscoveryClient } from './discovery-client';
import { FAILOVER_APP_HEADER, failoverHeaders, withFailoverHeader } from './failover-fetch';
import { failoverSettingsFrom, isFailoverEnabled } from './failover-settings';

const baseEnv = { FAILOVER_DISCOVERY_URLS: [] as string[], FAILOVER_APP_KEY: 'aghgradualhq', FAILOVER_NODE_NAME: 'NAS' };

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('configuración de AGHFailover', () => {
  test('sin FAILOVER_PROXY_URL está desactivado y sin instancias de Discovery', () => {
    const settings = failoverSettingsFrom(baseEnv);
    assert.equal(isFailoverEnabled(settings), false);
    assert.deepEqual(settings.discoveryUrls, []);
  });

  test('con proxy y sin mirrors, Discovery es el propio proxy (sin barra final)', () => {
    const settings = failoverSettingsFrom({ ...baseEnv, FAILOVER_PROXY_URL: 'https://proxy.test/' });
    assert.equal(isFailoverEnabled(settings), true);
    assert.deepEqual(settings.discoveryUrls, ['https://proxy.test']);
  });

  test('los mirrors configurados sustituyen al proxy como lista de Discovery', () => {
    const settings = failoverSettingsFrom({ ...baseEnv, FAILOVER_PROXY_URL: 'https://proxy.test', FAILOVER_DISCOVERY_URLS: ['https://a.test/', 'https://b.test'] });
    assert.deepEqual(settings.discoveryUrls, ['https://a.test', 'https://b.test']);
  });
});

describe('cliente de Discovery', () => {
  const settings = failoverSettingsFrom({
    ...baseEnv,
    FAILOVER_PROXY_URL: 'https://proxy.test',
    FAILOVER_DISCOVERY_URLS: ['https://a.test', 'https://b.test'],
    FAILOVER_DB_CLUSTER: 'GradualHQ',
    FAILOVER_SERVICE_TOKEN: 'token-de-prueba',
  });
  const server = { app: 'AGHGradualHQ', baseUrl: 'https://p1.test', serverName: 'P1', servers: [] };

  test('consulta la app por su appKey y devuelve la primera instancia que responde', async () => {
    const urls: string[] = [];
    const client = createDiscoveryClient(settings, { fetchImpl: (async (url: string) => (urls.push(url), jsonResponse(server))) as unknown as typeof fetch });
    const result = await client.activeServer();
    assert.equal(result.source, 'https://a.test');
    assert.equal(result.stale, false);
    assert.deepEqual(urls, ['https://a.test/api/v1/active-server?app=aghgradualhq']);
  });

  test('si la principal falla pasa al mirror', async () => {
    const client = createDiscoveryClient(settings, {
      fetchImpl: (async (url: string) => (url.startsWith('https://a.test') ? jsonResponse({}, 503) : jsonResponse(server))) as unknown as typeof fetch,
    });
    const result = await client.activeServer();
    assert.equal(result.source, 'https://b.test');
  });

  test('si no responde ninguna devuelve el último valor conocido marcado como obsoleto', async () => {
    let down = false;
    const client = createDiscoveryClient(settings, {
      fetchImpl: (async () => {
        if (down) throw new TypeError('fetch failed');
        return jsonResponse(server);
      }) as unknown as typeof fetch,
    });
    await client.activeServer();
    down = true;
    const result = await client.activeServer();
    assert.equal(result.stale, true);
    assert.equal(result.data.serverName, 'P1');
  });

  test('sin respuesta y sin valor previo lanza DiscoveryUnavailableError', async () => {
    const client = createDiscoveryClient(settings, { fetchImpl: (async () => jsonResponse({}, 404)) as unknown as typeof fetch });
    await assert.rejects(client.activeServer(), DiscoveryUnavailableError);
  });

  test('la conexión de BD se pide con el token de servicio y el cluster codificado', async () => {
    let seen: { url: string; authorization?: string } | undefined;
    const client = createDiscoveryClient(settings, {
      fetchImpl: (async (url: string, init: RequestInit) => {
        seen = { url, authorization: (init.headers as Record<string, string>).authorization };
        return jsonResponse({ cluster: 'GradualHQ', database: 'agh_gradualhq', activeNode: 'P1', url: 'postgresql://u:p@h/db', ttl: 300 });
      }) as unknown as typeof fetch,
    });
    const result = await client.databaseConnection();
    assert.equal(result.data.ttl, 300);
    assert.equal(seen?.url, 'https://a.test/api/v1/active-database/connection?cluster=GradualHQ');
    assert.equal(seen?.authorization, 'Bearer token-de-prueba');
  });

  test('la conexión de BD exige token y cluster configurados', () => {
    const client = createDiscoveryClient(failoverSettingsFrom({ ...baseEnv, FAILOVER_PROXY_URL: 'https://proxy.test' }));
    assert.throws(() => client.databaseConnection(), /FAILOVER_SERVICE_TOKEN/);
  });
});

describe('fetch con cabecera de AGHFailover', () => {
  test('añade X-Failover-App y conserva el resto de cabeceras', async () => {
    let received: Headers | undefined;
    const fetchImpl = (async (_url: string, init: RequestInit) => ((received = new Headers(init.headers)), new Response('{}'))) as unknown as typeof fetch;
    await withFailoverHeader(fetchImpl, 'aghgradualhq')('https://x.test', { headers: { authorization: 'Bearer abc' } });
    assert.equal(received?.get(FAILOVER_APP_HEADER), 'aghgradualhq');
    assert.equal(received?.get('authorization'), 'Bearer abc');
  });

  test('sin clave devuelve el mismo fetch', () => {
    const fetchImpl = (async () => new Response('{}')) as unknown as typeof fetch;
    assert.equal(withFailoverHeader(fetchImpl, undefined), fetchImpl);
  });

  test('failoverHeaders devuelve la cabecera o nada', () => {
    assert.deepEqual(failoverHeaders('aghgradualhq'), { [FAILOVER_APP_HEADER]: 'aghgradualhq' });
    assert.equal(failoverHeaders(undefined), undefined);
  });
});
