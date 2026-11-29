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

test('las migraciones usan conexión directa: se quita el pooler de Neon y pgbouncer', async () => {
  const { directMigrationUrl } = await import('./db-init.js');
  assert.equal(
    directMigrationUrl('postgresql://u:p@ep-x-pooler.c-9.us-east-2.aws.neon.tech:5432/agh?sslmode=require&pgbouncer=true'),
    'postgresql://u:p@ep-x.c-9.us-east-2.aws.neon.tech:5432/agh?sslmode=require',
  );
  assert.equal(directMigrationUrl('postgresql://u:p@nas.test:5434/agh?schema=public'), 'postgresql://u:p@nas.test:5434/agh?schema=public');
});
