import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DiscoveryUnavailableError, type DiscoveryClient } from './discovery-client';
import { createFailoverStatusService } from './failover-status';
import { failoverSettingsFrom } from './failover-settings';

const settings = (extra = {}) =>
  failoverSettingsFrom({ FAILOVER_PROXY_URL: 'https://proxy.test', FAILOVER_DISCOVERY_URLS: [], FAILOVER_APP_KEY: 'aghgradualhq', FAILOVER_NODE_NAME: 'NAS', FAILOVER_DB_CLUSTER: 'GradualHQ', ...extra });
const connected = async () => ({ host: '10.0.0.5', port: 5434, database: 'agh_gradualhq', readOnly: false });

const discovery = (overrides: Partial<DiscoveryClient> = {}): DiscoveryClient => ({
  activeServer: async () => ({
    source: 'https://proxy.test',
    stale: false,
    data: {
      app: 'AGHGradualHQ', activeServerId: 's1', serverName: 'P1', baseUrl: 'https://p1.test', host: 'p1.test', port: 443,
      servers: [
        { serverId: 's1', priority: 1, health: 'Closed', adminState: 'Enabled', name: 'P1', url: 'https://p1.test' },
        { serverId: 's2', priority: 2, health: 'Closed', adminState: 'Enabled', name: 'P2', url: 'https://p2.test' },
      ],
    },
  }),
  activeDatabase: async () => ({
    source: 'https://proxy.test',
    stale: false,
    data: { cluster: 'GradualHQ', database: 'agh_gradualhq', activeNode: { name: 'AGH', host: 'nas.test', port: 5434 }, standbys: [{ name: 'Neon', host: 'neon.test', port: 5432 }] },
  }),
  databaseConnection: async () => assert.fail('no debe pedir credenciales'),
  ...overrides,
});

describe('estado de AGHFailover para el Owner', () => {
  test('sin AGHFailover configurado solo informa del nodo local y la base conectada', async () => {
    const service = createFailoverStatusService({ settings: failoverSettingsFrom({ FAILOVER_DISCOVERY_URLS: [], FAILOVER_APP_KEY: 'x', FAILOVER_NODE_NAME: 'local' }), discovery: discovery(), connectedNode: connected });
    const status = await service.status();
    assert.equal(status.enabled, false);
    assert.equal(status.app, undefined);
    assert.equal(status.connected.host, '10.0.0.5');
  });

  test('muestra el servidor de aplicación y la base de datos activos con sus réplicas', async () => {
    const status = await createFailoverStatusService({ settings: settings(), discovery: discovery(), connectedNode: connected }).status();
    assert.equal(status.enabled, true);
    assert.equal(status.node.name, 'NAS');
    assert.equal(status.app?.activeServerName, 'P1');
    assert.deepEqual(status.app?.servers.map((s) => [s.name, s.active]), [['P1', true], ['P2', false]]);
    assert.equal(status.database?.activeNode?.name, 'AGH');
    assert.equal(status.database?.standbys[0].name, 'Neon');
    assert.equal(status.connected.readOnly, false);
  });

  test('no devuelve credenciales ni la cadena de conexión', async () => {
    const status = await createFailoverStatusService({ settings: settings({ FAILOVER_SERVICE_TOKEN: 'token-secreto' }), discovery: discovery(), connectedNode: connected }).status();
    assert.doesNotMatch(JSON.stringify(status), /token-secreto|postgresql:/);
  });

  test('si AGHFailover no responde lo indica y sigue mostrando la base conectada', async () => {
    const down = discovery({ activeServer: async () => Promise.reject(new DiscoveryUnavailableError(['a'])), activeDatabase: async () => Promise.reject(new DiscoveryUnavailableError(['a'])) });
    const status = await createFailoverStatusService({ settings: settings(), discovery: down, connectedNode: connected }).status();
    assert.equal(status.app?.reachable, false);
    assert.equal(status.database?.reachable, false);
    assert.equal(status.connected.host, '10.0.0.5');
  });

  test('si Discovery no responde pero hay valor previo, lo marca como obsoleto', async () => {
    const stale = discovery({ activeServer: async () => ({ ...(await discovery().activeServer()), stale: true }) });
    const status = await createFailoverStatusService({ settings: settings(), discovery: stale, connectedNode: connected }).status();
    assert.equal(status.app?.reachable, true);
    assert.equal(status.app?.stale, true);
  });

  test('si no se puede consultar la base conectada, devuelve el error sin romper', async () => {
    const status = await createFailoverStatusService({ settings: settings(), discovery: discovery(), connectedNode: async () => Promise.reject(new Error('caída')) }).status();
    assert.equal(status.connected.error, 'Error');
    assert.equal(status.connected.host, null);
  });
});
