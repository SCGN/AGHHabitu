import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env['DATABASE_URL'] ??= 'postgresql://postgres:x@localhost:5432/prueba';
process.env['GRADUALHQ_APP_SECRET'] ??= 'secreto-propio-de-la-app-de-pruebas-0123456789';

test('db push solo se permite contra una base local; nunca contra la base común remota del equipo', async () => {
  const { isLocalDatabase } = await import('./db-init.js');
  assert.equal(isLocalDatabase('postgresql://u:p@localhost:5432/agh_habitu_dev'), true);
  assert.equal(isLocalDatabase('postgresql://u:p@127.0.0.1:5432/agh_habitu_dev'), true);
  assert.equal(isLocalDatabase('postgresql://u:p@[::1]:5432/agh_habitu_dev'), true);
  assert.equal(isLocalDatabase('postgresql://u:p@nas.example.com:5434/agh_habitu_dev'), false);
  assert.equal(isLocalDatabase('postgresql://u:p@postgres:5432/agh_habitu_dev'), false);
});
