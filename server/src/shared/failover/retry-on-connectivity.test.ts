import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { retryOnConnectivityError } from './retry-on-connectivity';

const connectionClosed = () => Object.assign(new Error('Server has closed the connection.'), { code: 'P1017' });

describe('reintento ante conexiones cortadas', () => {
  test('una conexión caducada se repite y la operación termina bien', async () => {
    let calls = 0;
    const result = await retryOnConnectivityError(async () => {
      calls += 1;
      if (calls < 3) throw connectionClosed();
      return 'ok';
    }, [1, 1]);
    assert.equal(result, 'ok');
    assert.equal(calls, 3);
  });

  test('un error que no es de conexión no se reintenta', async () => {
    let calls = 0;
    await assert.rejects(
      retryOnConnectivityError(async () => {
        calls += 1;
        throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
      }, [1, 1]),
      /Unique constraint/,
    );
    assert.equal(calls, 1);
  });

  test('si la base sigue caída se propaga el último error', async () => {
    let calls = 0;
    await assert.rejects(
      retryOnConnectivityError(async () => {
        calls += 1;
        throw connectionClosed();
      }, [1, 1]),
      /closed the connection/,
    );
    assert.equal(calls, 3);
  });
});
