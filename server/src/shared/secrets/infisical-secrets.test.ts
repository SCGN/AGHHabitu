import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { loadInfisicalSecrets } from './infisical-secrets';

const bootstrapEnv = () => ({ INFISICAL_CLIENT_ID: 'id', INFISICAL_CLIENT_SECRET: 'secreto', INFISICAL_PROJECT_ID: 'proyecto' }) as NodeJS.ProcessEnv;

/** Infisical simulado: login y lectura del secreto con el JSON indicado. */
const infisical = (secretValue: string | undefined, calls: string[] = []) =>
  (async (url: string) => {
    calls.push(url);
    if (url.includes('/auth/universal-auth/login')) return new Response(JSON.stringify({ accessToken: 't' }));
    return secretValue === undefined ? new Response('{}', { status: 404 }) : new Response(JSON.stringify({ secret: { secretValue } }));
  }) as unknown as typeof fetch;

describe('cargador de secretos de Infisical', () => {
  test('sin variables de arranque no hace nada', async () => {
    const env = {} as NodeJS.ProcessEnv;
    const result = await loadInfisicalSecrets({ env, fetchImpl: infisical('{}') });
    assert.equal(result.disabled, true);
    assert.deepEqual(env, {});
  });

  test('completa el entorno con el JSON de SECRETS y no pisa lo ya definido', async () => {
    const env: NodeJS.ProcessEnv = { ...bootstrapEnv(), MFA_ENCRYPTION_KEY: 'del-entorno' };
    const result = await loadInfisicalSecrets({ env, fetchImpl: infisical(JSON.stringify({ IAM_IP_PEPPER: 'pepper-123', MFA_ENCRYPTION_KEY: 'de-infisical' })) });
    assert.equal(env.IAM_IP_PEPPER, 'pepper-123');
    assert.equal(env.MFA_ENCRYPTION_KEY, 'del-entorno');
    assert.deepEqual(result.loaded, ['IAM_IP_PEPPER']);
    assert.deepEqual(result.kept, ['MFA_ENCRYPTION_KEY']);
  });

  test('consulta el entorno, la ruta y el secreto configurados', async () => {
    const calls: string[] = [];
    const env: NodeJS.ProcessEnv = { ...bootstrapEnv(), INFISICAL_ENVIRONMENT: 'prod', INFISICAL_SECRET_PATH: '/kanban', INFISICAL_API_URL: 'https://infisical.test/' };
    await loadInfisicalSecrets({ env, fetchImpl: infisical('{}', calls) });
    assert.match(calls[1], /^https:\/\/infisical\.test\/api\/v3\/secrets\/raw\/SECRETS\?/);
    assert.match(calls[1], /environment=prod/);
    assert.match(calls[1], /secretPath=%2Fkanban/);
  });

  test('ignora nombres no permitidos (variables de arranque, sistema o con formato extraño)', async () => {
    const env = bootstrapEnv();
    const result = await loadInfisicalSecrets({
      env,
      fetchImpl: infisical(JSON.stringify({ INFISICAL_CLIENT_ID: 'otro', NODE_ENV: 'production', 'minuscula': 'x', 'CON-GUION': 'x', BUENA: 'ok' })),
    });
    assert.deepEqual(result.loaded, ['BUENA']);
    assert.equal(env.INFISICAL_CLIENT_ID, 'id');
    assert.equal(env.NODE_ENV, undefined);
  });

  test('si Infisical falla avisa sin valores y sigue con el entorno local', async () => {
    const warnings: string[] = [];
    const env: NodeJS.ProcessEnv = { ...bootstrapEnv(), INFISICAL_CLIENT_SECRET: 'cs-ultra-privado' };
    const result = await loadInfisicalSecrets({ env, fetchImpl: infisical(undefined), warn: (m) => warnings.push(m) });
    assert.ok(result.error);
    assert.equal(warnings.length, 1);
    assert.doesNotMatch(warnings[0], /ultra-privado/);
  });

  test('un JSON inválido no filtra el contenido en el aviso', async () => {
    const warnings: string[] = [];
    const result = await loadInfisicalSecrets({ env: bootstrapEnv(), fetchImpl: infisical('clave-super-secreta-no-json'), warn: (m) => warnings.push(m) });
    assert.match(result.error ?? '', /JSON válido/);
    assert.doesNotMatch(warnings.join(), /super-secreta/);
  });

  test('un valor JSON que no es un objeto se rechaza', async () => {
    const result = await loadInfisicalSecrets({ env: bootstrapEnv(), fetchImpl: infisical('["a"]'), warn: () => undefined });
    assert.match(result.error ?? '', /objeto JSON/);
  });
});
