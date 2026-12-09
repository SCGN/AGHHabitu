import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createRetiringClients } from './retiring-clients';

const fakeClient = (name: string, log: string[]) => ({ $disconnect: async () => void log.push(name) });

const manualTimers = () => {
  const pending = new Map<number, () => void>();
  let next = 0;
  return {
    schedule: (run: () => void) => {
      const id = next++;
      pending.set(id, run);
      return () => void pending.delete(id);
    },
    fire: () => [...pending.values()].forEach((run) => run()),
    count: () => pending.size,
  };
};

describe('clientes de base de datos retirados', () => {
  test('el cliente se cierra al terminar la gracia', async () => {
    const log: string[] = [];
    const timers = manualTimers();
    createRetiringClients({ max: 2, schedule: timers.schedule }).retire(fakeClient('a', log), 30_000);
    assert.deepEqual(log, []);
    timers.fire();
    assert.deepEqual(log, ['a']);
  });

  test('pasado el tope, el más antiguo se cierra de inmediato y su temporizador se cancela', () => {
    const log: string[] = [];
    const timers = manualTimers();
    const retiring = createRetiringClients({ max: 2, schedule: timers.schedule });
    retiring.retire(fakeClient('a', log), 30_000);
    retiring.retire(fakeClient('b', log), 30_000);
    assert.deepEqual(log, []);
    retiring.retire(fakeClient('c', log), 30_000);
    assert.deepEqual(log, ['a']);
    assert.equal(timers.count(), 2);
    timers.fire();
    assert.deepEqual(log, ['a', 'b', 'c']);
  });

  test('un cliente que ya se cerró no se vuelve a cerrar al desplazarlo', () => {
    const log: string[] = [];
    const timers = manualTimers();
    const retiring = createRetiringClients({ max: 1, schedule: timers.schedule });
    retiring.retire(fakeClient('a', log), 1);
    timers.fire();
    retiring.retire(fakeClient('b', log), 1);
    retiring.retire(fakeClient('c', log), 1);
    assert.deepEqual(log, ['a', 'b']);
  });

  test('un fallo al cerrar no se propaga', async () => {
    const timers = manualTimers();
    createRetiringClients({ max: 1, schedule: timers.schedule }).retire({ $disconnect: () => Promise.reject(new Error('ya cerrado')) }, 1);
    timers.fire();
    await new Promise((resolve) => setImmediate(resolve));
  });

  test('closeAll cierra todos los pendientes y cancela sus temporizadores', async () => {
    const log: string[] = [];
    const timers = manualTimers();
    const retiring = createRetiringClients({ max: 3, schedule: timers.schedule });
    retiring.retire(fakeClient('a', log), 30_000);
    retiring.retire(fakeClient('b', log), 30_000);
    await retiring.closeAll();
    assert.deepEqual(log, ['a', 'b']);
    assert.equal(timers.count(), 0);
    timers.fire();
    assert.deepEqual(log, ['a', 'b']);
  });
});
