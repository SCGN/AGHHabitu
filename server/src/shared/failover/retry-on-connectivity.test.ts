import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { isReadOperation, retryOnConnectivityError } from './retry-on-connectivity';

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

  test('una escritura no se repite si la conexión se corta a mitad (podría haberse confirmado)', async () => {
    let calls = 0;
    await assert.rejects(
      retryOnConnectivityError(
        async () => {
          calls += 1;
          throw connectionClosed();
        },
        [1, 1],
        { idempotent: false },
      ),
      /closed the connection/,
    );
    assert.equal(calls, 1);
  });

  test('una escritura sí se repite si la conexión no llegó a establecerse', async () => {
    let calls = 0;
    const result = await retryOnConnectivityError(
      async () => {
        calls += 1;
        if (calls < 3) throw Object.assign(new Error("Can't reach database server at `db:5432`"), { code: 'P1001' });
        return 'ok';
      },
      [1, 1],
      { idempotent: false },
    );
    assert.equal(result, 'ok');
    assert.equal(calls, 3);
  });

  test('qué operaciones de Prisma son lecturas', () => {
    for (const operation of ['findMany', 'findUnique', 'findFirstOrThrow', 'count', 'aggregate', 'groupBy']) assert.equal(isReadOperation(operation), true, operation);
    for (const operation of ['create', 'createMany', 'update', 'upsert', 'delete', 'deleteMany', '$queryRaw', '$executeRaw']) assert.equal(isReadOperation(operation), false, operation);
  });
});

describe('reintento por concurrencia y SQLSTATE', () => {
  test('40001 y 40P01 se repiten también en escrituras', async () => {
    for (const code of ['40001', '40P01']) {
      let calls = 0;
      const result = await retryOnConnectivityError(
        async () => {
          if (++calls < 2) throw Object.assign(new Error('conflicto'), { code });
          return 'ok';
        },
        [1],
        { idempotent: false },
      );
      assert.equal(result, 'ok');
      assert.equal(calls, 2);
    }
  });

  test('credenciales (28P01) no se reintentan en bucle', async () => {
    let calls = 0;
    await assert.rejects(retryOnConnectivityError(async () => { calls += 1; throw Object.assign(new Error('x'), { code: '28P01' }); }, [1, 1]));
    assert.equal(calls, 1);
  });
});
