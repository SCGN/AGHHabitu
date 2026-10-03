import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';

const serverRoot = path.resolve(__dirname, '../..');

function loadConfig(overrides: Record<string, string>) {
  const script = "const { HOST_JWKS_URL } = require('./src/config'); process.stdout.write(JSON.stringify({ jwks: HOST_JWKS_URL }));";
  return spawnSync(process.execPath, ['--import', 'tsx', '-e', script], {
    cwd: serverRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      DATABASE_URL: 'postgresql://postgres:x@localhost:5432/prueba',
      HOST_BASE_URL: 'http://host.test:3000',
      GRADUALHQ_APP_SECRET: 'secreto-propio-de-la-app-de-pruebas-0123456789',
      HOST_JWKS_URL: '',
      ...overrides,
    },
  });
}

test('sin HOST_JWKS_URL, las claves se toman del JWKS del host', () => {
  const result = loadConfig({});
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { jwks: 'http://host.test:3000/.well-known/jwks.json' });
});

test('sin el secreto propio de la app (firma v2) no arranca', () => {
  const result = loadConfig({ GRADUALHQ_APP_SECRET: '' });
  assert.equal(result.status, 1);
});
