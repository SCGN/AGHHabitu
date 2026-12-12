import { Prisma } from '@prisma/client';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyQueuedWrite, createOutageWriteQueue, deserializeArgs, runAsReplay, serializeArgs, type QueuedWrite } from './outage-write-queue';

const notConnected = () => Object.assign(new Error("Can't reach database server"), { code: 'P1001' });
const connectionCut = () => Object.assign(new Error('Server has closed the connection.'), { code: 'P1017' });
const models = new Map([
  ['Card', { name: 'Card', generatedStringId: 'Id' }],
  ['Setting', { name: 'Setting' }],
]);

function harness(executeError?: () => Error) {
  const queued: QueuedWrite[] = [];
  const executed: unknown[] = [];
  const queue = createOutageWriteQueue({ models, enqueue: (write) => void queued.push(write) });
  const call = (model: string | undefined, operation: string, args: unknown, inTransaction = false) =>
    queue.intercept({
      model,
      operation,
      args,
      inTransaction,
      execute: async (finalArgs) => {
        executed.push(finalArgs);
        if (executeError) throw executeError();
        return { ok: true };
      },
    });
  return { queued, executed, call };
}

describe('serialización de argumentos', () => {
  it('conserva Date, BigInt, Bytes, Decimal y los nulos de Prisma', () => {
    const original = { when: new Date('2026-12-12T10:00:00Z'), big: 9007199254740993n, bytes: Buffer.from('hola'), price: new Prisma.Decimal('12.50'), a: Prisma.DbNull, b: Prisma.JsonNull, nested: [{ n: 1 }] };
    const back = deserializeArgs(serializeArgs(original)!) as typeof original;
    assert.equal(back.when.toISOString(), '2026-12-12T10:00:00.000Z');
    assert.equal(back.big, 9007199254740993n);
    assert.equal(back.bytes.toString(), 'hola');
    assert.equal(String(back.price), '12.5');
    assert.equal(back.a, Prisma.DbNull);
    assert.equal(back.b, Prisma.JsonNull);
    assert.deepEqual(back.nested, [{ n: 1 }]);
  });

  it('rechaza lo que no sabe conservar', () => {
    assert.equal(serializeArgs({ x: new Map() }), undefined);
    assert.equal(serializeArgs({ x: () => 1 }), undefined);
  });
});

describe('escrituras durante un corte', () => {
  it('con la base sana ejecuta directo y no encola', async () => {
    const { queued, call } = harness();
    assert.deepEqual(await call('Card', 'create', { data: { Title: 'a' } }), { ok: true });
    assert.equal(queued.length, 0);
  });

  it('create: fija el id antes de escribir y, sin conexión, encola y responde «recibido»', async () => {
    const { queued, executed, call } = harness(notConnected);
    const result = (await call('Card', 'create', { data: { Title: 'a' } })) as { Id: string; Title: string };
    assert.equal(result.Title, 'a');
    assert.match(result.Id, /^[0-9a-f-]{36}$/);
    assert.equal((executed[0] as { data: { Id: string } }).data.Id, result.Id);
    assert.equal(queued.length, 1);
    assert.equal((deserializeArgs(queued[0].args as string) as { data: { Id: string } }).data.Id, result.Id);
  });

  it('update por valor se encola también con la conexión cortada a mitad (COMMIT dudoso)', async () => {
    const { queued, call } = harness(connectionCut);
    await call('Setting', 'update', { where: { Key: 'k' }, data: { Value: 'v' } });
    assert.equal(queued.length, 1);
  });

  it('un incremento no se encola si pudo confirmarse ya, pero sí si nunca llegó a la base', async () => {
    const cut = harness(connectionCut);
    await assert.rejects(cut.call('Setting', 'update', { where: { Key: 'k' }, data: { Count: { increment: 1 } } }), { code: 'P1017' });
    assert.equal(cut.queued.length, 0);
    const down = harness(notConnected);
    await down.call('Setting', 'update', { where: { Key: 'k' }, data: { Count: { increment: 1 } } });
    assert.equal(down.queued.length, 1);
  });

  it('create sin id generado por la app solo se encola si no se llegó a conectar', async () => {
    const cut = harness(connectionCut);
    await assert.rejects(cut.call('Setting', 'create', { data: { Key: 'k', Value: 'v' } }));
    assert.equal(cut.queued.length, 0);
    const down = harness(notConnected);
    await down.call('Setting', 'create', { data: { Key: 'k', Value: 'v' } });
    assert.equal(down.queued.length, 1);
  });

  it('no encola: lecturas, transacciones, identidad, nonces, repeticiones ni errores de datos', async () => {
    const down = harness(notConnected);
    await assert.rejects(down.call('Card', 'findMany', {}));
    await assert.rejects(down.call('Card', 'create', { data: {} }, true));
    await assert.rejects(down.call('IamSession', 'create', { data: {} }));
    await assert.rejects(down.call('RequestNonce', 'create', { data: {} }));
    await assert.rejects(down.call(undefined, 'create', { data: {} }));
    await assert.rejects(runAsReplay(() => down.call('Card', 'create', { data: {} })));
    assert.equal(down.queued.length, 0);

    const data = harness(() => Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }));
    await assert.rejects(data.call('Card', 'create', { data: {} }), { code: 'P2002' });
    assert.equal(data.queued.length, 0);
  });

  it('si no puede encolar, propaga el error original', async () => {
    const queue = createOutageWriteQueue({ models, enqueue: () => { throw new Error('disco lleno'); } });
    await assert.rejects(
      queue.intercept({ model: 'Card', operation: 'update', args: { where: { Id: '1' }, data: { Title: 'x' } }, inTransaction: false, execute: async () => { throw notConnected(); } }),
      { code: 'P1001' },
    );
  });
});

describe('aplicar una escritura de la cola', () => {
  const write = (operation: string, args: unknown): QueuedWrite => ({ model: 'Card', operation, args: serializeArgs(args)! });
  const delegate = (calls: unknown[], fail?: { code: string }) => () => ({
    create: async (args: unknown) => { calls.push(['create', args]); if (fail) throw Object.assign(new Error('x'), fail); },
    update: async (args: unknown) => { calls.push(['update', args]); if (fail) throw Object.assign(new Error('x'), fail); },
    createMany: async (args: unknown) => void calls.push(['createMany', args]),
  });

  it('éxito si ya estaba aplicada: clave duplicada al crear, fila inexistente al actualizar', async () => {
    await applyQueuedWrite(write('create', { data: { Id: '1' } }), delegate([], { code: 'P2002' }));
    await applyQueuedWrite(write('update', { where: { Id: '1' }, data: {} }), delegate([], { code: 'P2025' }));
  });

  it('createMany se repite con skipDuplicates', async () => {
    const calls: unknown[] = [];
    await applyQueuedWrite(write('createMany', { data: [{ Id: '1' }] }), delegate(calls));
    assert.deepEqual(calls[0], ['createMany', { data: [{ Id: '1' }], skipDuplicates: true }]);
  });

  it('otros errores se propagan para que la cola decida', async () => {
    await assert.rejects(applyQueuedWrite(write('create', { data: {} }), delegate([], { code: 'P2003' })), { code: 'P2003' });
  });

  it('restaura el contexto de la petición al aplicar', async () => {
    const seen: unknown[] = [];
    await applyQueuedWrite({ ...write('create', { data: {} }), context: 7 }, delegate([]), async (context, fn) => { seen.push(context); await fn(); });
    assert.deepEqual(seen, [7]);
  });
});
