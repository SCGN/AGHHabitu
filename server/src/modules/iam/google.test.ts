import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { createGoogleVerifier } from './google';

const CLIENT_ID = 'cliente-123.apps.googleusercontent.com';

async function setup() {
  const pair = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'g1', alg: 'RS256', use: 'sig' };
  const keys = createLocalJWKSet({ keys: [jwk] });
  const idToken = (claims: Record<string, unknown>, issuer = 'https://accounts.google.com', audience = CLIENT_ID) =>
    new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'g1' }).setIssuer(issuer).setAudience(audience).setExpirationTime('5m').sign(pair.privateKey);
  return { keys, idToken };
}

const tokenResponse = (idToken: string, calls: { url: string; body: string }[] = []) =>
  (async (url: string, init?: RequestInit) => {
    calls.push({ url, body: String(init?.body) });
    return new Response(JSON.stringify({ id_token: idToken }), { status: 200 });
  }) as unknown as typeof fetch;

describe('Google: canje del código y validación del id_token', () => {
  test('canjea el código con el secreto del cliente (postmessage) y devuelve el perfil', async () => {
    const { keys, idToken } = await setup();
    const calls: { url: string; body: string }[] = [];
    const verifier = createGoogleVerifier({
      clientId: CLIENT_ID,
      resolveSecret: async () => 'secreto-de-prueba', // secret-guard: allow
      keys,
      fetchImpl: tokenResponse(await idToken({ sub: 'g-1', email: 'ana@gmail.com', email_verified: true, name: 'Ana' }), calls),
    });
    assert.deepEqual(await verifier.verifyCode('codigo-1234567890'), { subject: 'g-1', email: 'ana@gmail.com', emailVerified: true, name: 'Ana' });
    assert.equal(calls[0]!.url, 'https://oauth2.googleapis.com/token');
    const form = new URLSearchParams(calls[0]!.body);
    assert.equal(form.get('redirect_uri'), 'postmessage');
    assert.equal(form.get('grant_type'), 'authorization_code');
    assert.equal(form.get('client_id'), CLIENT_ID);
    assert.equal(form.get('code'), 'codigo-1234567890');
  });

  test('rechaza otra audiencia, otro emisor, otra firma, un nonce distinto y una respuesta de Google fallida', async () => {
    const { keys, idToken } = await setup();
    const other = await setup();
    const make = (token: string, status = 200) =>
      createGoogleVerifier({ clientId: CLIENT_ID, resolveSecret: async () => 'x', keys, fetchImpl: (async () => new Response(JSON.stringify({ id_token: token }), { status })) as unknown as typeof fetch });
    const claims = { sub: 'g-1', email: 'ana@gmail.com', email_verified: true };
    const reject = (promise: Promise<unknown>) => assert.rejects(promise, (e: { code?: string }) => e.code === 'GOOGLE_INVALID');
    await reject(make(await idToken(claims, 'https://accounts.google.com', 'otro-cliente')).verifyCode('c'));
    await reject(make(await idToken(claims, 'https://evil.example')).verifyCode('c'));
    await reject(make(await other.idToken(claims)).verifyCode('c'));
    await reject(make(await idToken({ ...claims, nonce: 'a' })).verifyCode('c', 'b'));
    await reject(make(await idToken(claims), 400).verifyCode('c'));
    await reject(make(await idToken({ sub: 'g-1' })).verifyCode('c'));
  });

  test('el correo no confirmado por Google se marca como tal', async () => {
    const { keys, idToken } = await setup();
    const verifier = createGoogleVerifier({ clientId: CLIENT_ID, resolveSecret: async () => 'x', keys, fetchImpl: tokenResponse(await idToken({ sub: 'g-2', email: 'x@y.co', email_verified: false })) });
    assert.equal((await verifier.verifyCode('c')).emailVerified, false);
  });
});
