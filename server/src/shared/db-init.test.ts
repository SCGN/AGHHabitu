import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { test } from 'node:test';

const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
process.env['DATABASE_URL'] ??= 'postgresql://postgres:x@localhost:5432/prueba';
process.env['JWT_PUBLIC_KEY'] ??= keys.publicKey;
process.env['JWT_PRIVATE_KEY'] ??= keys.privateKey;
process.env['GRADUALHQ_EVENTS_SECRET'] ??= 'secreto-de-prueba-0123456789';

test('db push solo se permite contra una base local; nunca contra la base común remota del equipo', async () => {
  const { isLocalDatabase } = await import('./db-init.js');
  assert.equal(isLocalDatabase('postgresql://u:p@localhost:5432/gradualhq_env'), true);
  assert.equal(isLocalDatabase('postgresql://u:p@127.0.0.1:5432/gradualhq_env'), true);
  assert.equal(isLocalDatabase('postgresql://u:p@[::1]:5432/gradualhq_env'), true);
  assert.equal(isLocalDatabase('postgresql://u:p@nas.example.com:5434/gradualhq_env'), false);
  assert.equal(isLocalDatabase('postgresql://u:p@postgres:5432/gradualhq_env'), false);
});
