import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createDurableOutbox, type DurableOutbox } from './durable-outbox';

const withState = (code: string) => Object.assign(new Error(`SQLSTATE ${code}`), { code });

/** Simula la tabla destino: `INSERT … ON CONFLICT (op_id) DO NOTHING` y un nodo que puede estar caído. */
function fakeDatabase() {
  const rows = new Map<string, string>();
  const state = { down: false, applyCalls: 0 };
  const apply = async (payload: { value: string; fail?: string }, opId: string) => {
    state.applyCalls += 1;
    if (state.down) throw withState('ECONNREFUSED');
    if (payload.fail) throw withState(payload.fail);
    if (!rows.has(opId)) rows.set(opId, payload.value);
  };
  return { rows, state, apply };
}

describe('durable outbox', () => {
  let dir: string;
  let outbox: DurableOutbox | undefined;
  let file: string;
  const noSleep = async () => undefined;

  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'outbox-'));
    file = path.join(dir, 'outbox.db');
  });
  afterEach(() => {
    outbox?.close();
    outbox = undefined;
    rmSync(dir, { recursive: true, force: true });
  });

  const open = (db: ReturnType<typeof fakeDatabase>, extra: Partial<Parameters<typeof createDurableOutbox>[0]> = {}) =>
    (outbox = createDurableOutbox({ file, handlers: { write: db.apply }, budgetMs: 50, sleep: noSleep, random: () => 0, ...extra }));

  it('corte y recuperación: 20 operaciones se conservan y se aplican una sola vez y en orden', async () => {
    const db = fakeDatabase();
    db.state.down = true;
    const queue = open(db);
    const ids = Array.from({ length: 20 }, (_, i) => queue.enqueue('write', { value: `v${i}` }));
    assert.equal(queue.stats().pending, 20);

    await queue.drain();
    assert.equal(queue.stats().pending, 20, 'sin nodo activo la cola se conserva');
    assert.equal(db.rows.size, 0);

    db.state.down = false;
    await queue.drain();
    assert.equal(queue.stats().pending, 0);
    assert.deepEqual([...db.rows.keys()], ids);
    assert.deepEqual([...db.rows.values()], Array.from({ length: 20 }, (_, i) => `v${i}`));
  });

  it('sin nodo activo no salta operaciones: conserva el orden', async () => {
    const db = fakeDatabase();
    db.state.down = true;
    const queue = open(db);
    queue.enqueue('write', { value: 'a' });
    queue.enqueue('write', { value: 'b' });
    await queue.drain();
    assert.equal(db.state.applyCalls > 0, true);
    assert.equal(queue.stats().pending, 2);
  });

  it('reinicio: las operaciones siguen en disco tras cerrar y reabrir', async () => {
    const db = fakeDatabase();
    db.state.down = true;
    const first = open(db);
    first.enqueue('write', { value: 'persistente' });
    first.close();

    db.state.down = false;
    const second = open(db);
    assert.equal(second.stats().pending, 1);
    await second.drain();
    assert.deepEqual([...db.rows.values()], ['persistente']);
    assert.equal(second.stats().pending, 0);
  });

  it('duplicado: aplicar dos veces la misma op_id deja una sola fila', async () => {
    const db = fakeDatabase();
    await db.apply({ value: 'x' }, 'op-1');
    await db.apply({ value: 'x' }, 'op-1');
    assert.equal(db.rows.size, 1);
  });

  it('si la app muere entre el COMMIT y el borrado, repetir es inofensivo', async () => {
    const db = fakeDatabase();
    const queue = open(db);
    const id = queue.enqueue('write', { value: 'z' });
    await db.apply({ value: 'z' }, id);
    await queue.drain();
    assert.equal(db.rows.size, 1);
    assert.equal(queue.stats().pending, 0);
  });

  it('error de datos: pasa a dead y las demás siguen aplicándose', async () => {
    const db = fakeDatabase();
    const queue = open(db);
    queue.enqueue('write', { value: 'a' });
    queue.enqueue('write', { value: 'mala', fail: '23505' });
    queue.enqueue('write', { value: 'c' });
    await queue.drain();
    assert.deepEqual([...db.rows.values()], ['a', 'c']);
    assert.deepEqual({ pending: queue.stats().pending, dead: queue.stats().dead }, { pending: 0, dead: 1 });
  });

  it('credenciales: no hace bucle, avisa y conserva la operación', async () => {
    const db = fakeDatabase();
    const errors: unknown[] = [];
    const queue = open(db, { onDatabaseError: (error) => void errors.push(error) });
    queue.enqueue('write', { value: 'a', fail: '28P01' });
    await queue.drain();
    assert.equal(db.state.applyCalls, 1);
    assert.equal(errors.length, 1);
    assert.equal(queue.stats().pending, 1);
  });

  it('un error desconocido no bloquea la cola para siempre: se aparta tras varios intentos', async () => {
    const db = fakeDatabase();
    const queue = open(db);
    queue.enqueue('write', { value: 'rara', fail: 'XX000' });
    queue.enqueue('write', { value: 'normal' });
    for (let cycle = 0; cycle < 4; cycle++) await queue.drain();
    assert.deepEqual({ pending: queue.stats().pending, dead: queue.stats().dead }, { pending: 2, dead: 0 });
    await queue.drain();
    assert.deepEqual({ pending: queue.stats().pending, dead: queue.stats().dead }, { pending: 0, dead: 1 });
    assert.deepEqual([...db.rows.values()], ['normal']);
  });

  it('mide tamaño y antigüedad de la cola', async () => {
    const db = fakeDatabase();
    let t = 1000;
    const queue = open(db, { now: () => t });
    queue.enqueue('write', { value: 'a' });
    t += 90_000;
    assert.deepEqual({ pending: queue.stats().pending, age: queue.stats().oldestPendingAgeMs }, { pending: 1, age: 90_000 });
  });

  it('avisa cuando la cola no se vacía', async () => {
    const db = fakeDatabase();
    db.state.down = true;
    const warnings: string[] = [];
    let t = 0;
    const queue = open(db, { now: () => t, sleep: async (ms) => void (t += ms), alertAgeMs: 1000, warn: (m) => void warnings.push(m) });
    queue.enqueue('write', { value: 'a' });
    t = 5000;
    await queue.drain();
    assert.equal(warnings.some((m) => m.includes('no se vacía')), true);
  });

  it('rechaza tipos sin manejador al encolar', () => {
    const queue = open(fakeDatabase());
    assert.throws(() => queue.enqueue('otro', {}), /sin manejador/);
  });
});
