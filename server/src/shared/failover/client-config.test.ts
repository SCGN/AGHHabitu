import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { failoverClientConfig } from './client-config';
import { failoverSettingsFrom } from './failover-settings';

const settings = (extra = {}) => failoverSettingsFrom({ FAILOVER_DISCOVERY_URLS: [], FAILOVER_APP_KEY: 'aghkanban', FAILOVER_NODE_NAME: 'NAS', ...extra });

describe('config.json del cliente con AGHFailover', () => {
  test('sin AGHFailover no añade nada', () => assert.deepEqual(failoverClientConfig(settings()), {}));

  test('con AGHFailover la API va por el proxy con la clave de la app', () => {
    assert.deepEqual(failoverClientConfig(settings({ FAILOVER_PROXY_URL: 'https://proxy.test/' })), { apiUrl: 'https://proxy.test/api/v1', failoverApp: 'aghkanban' });
  });

  test('con mirrors de Discovery los incluye', () => {
    const config = failoverClientConfig(settings({ FAILOVER_PROXY_URL: 'https://proxy.test', FAILOVER_DISCOVERY_URLS: ['https://a.test', 'https://b.test'] }));
    assert.deepEqual(config.failoverDiscovery, ['https://a.test', 'https://b.test']);
  });
});
