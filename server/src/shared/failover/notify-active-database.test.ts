import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { notifyActiveDatabase } from './notify-active-database';

describe('aviso de errores de base de datos a AGHFailover', () => {
  test('no espera a que AGHFailover responda', () => {
    let called = 0;
    const never = { onError: () => (called += 1, new Promise<void>(() => undefined)) };
    notifyActiveDatabase(never, { code: 'P1001' });
    assert.equal(called, 1);
  });

  test('un fallo del aviso no se propaga', async () => {
    notifyActiveDatabase({ onError: () => Promise.reject(new Error('Discovery caído')) }, { code: 'P1001' });
    await new Promise((resolve) => setImmediate(resolve));
  });

  test('sin AGHFailover configurado no hace nada', () => {
    notifyActiveDatabase(undefined, { code: 'P1001' });
  });
});
