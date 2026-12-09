import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createShutdown, type ShutdownSteps } from './graceful-shutdown';

const build = (overrides: Partial<ShutdownSteps> = {}) => {
  const log: string[] = [];
  const steps: ShutdownSteps = {
    stopBackgroundWork: () => void log.push('stop'),
    flushPending: async () => void log.push('flush'),
    closeServer: async () => void log.push('server'),
    closeDatabase: async () => void log.push('database'),
    exit: (code) => void log.push(`exit:${code}`),
    ...overrides,
  };
  return { shutdown: createShutdown(steps), log };
};

describe('apagado ordenado', () => {
  test('detiene trabajos, cierra el servidor, entrega lo pendiente, cierra la base de datos y sale', async () => {
    const { shutdown, log } = build();
    await shutdown();
    assert.deepEqual(log, ['stop', 'server', 'flush', 'database', 'exit:0']);
  });

  test('una segunda señal no lanza otro apagado', async () => {
    const { shutdown, log } = build();
    await Promise.all([shutdown(), shutdown()]);
    await shutdown();
    assert.equal(log.filter((entry) => entry === 'database').length, 1);
    assert.equal(log.filter((entry) => entry === 'exit:0').length, 1);
  });

  test('lo pendiente que no termina no impide cerrar la base de datos', async () => {
    const { shutdown, log } = build({ flushPending: () => new Promise(() => undefined), flushTimeoutMs: 20 });
    await shutdown();
    assert.deepEqual(log, ['stop', 'server', 'database', 'exit:0']);
  });

  test('un paso que falla no impide los siguientes y el error se informa', async () => {
    const errors: string[] = [];
    const { shutdown, log } = build({ closeServer: () => Promise.reject(new Error('boom')), onError: (step) => void errors.push(step) });
    await shutdown();
    assert.deepEqual(errors, ['closeServer']);
    assert.deepEqual(log, ['stop', 'flush', 'database', 'exit:0']);
  });
});
