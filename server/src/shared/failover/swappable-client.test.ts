import assert from 'node:assert/strict';
import { describe, mock, test } from 'node:test';
import { swappableProxy } from './swappable-client';

const makeClient = (name: string) => ({ name, ping: () => name });

describe('cliente intercambiable', () => {
  test('delega en el cliente vigente tras cambiarlo', () => {
    const holder = { current: makeClient('a') };
    const proxy = swappableProxy(holder);
    assert.equal(proxy.ping(), 'a');
    holder.current = makeClient('b');
    assert.equal(proxy.ping(), 'b');
    assert.equal(proxy.name, 'b');
  });

  test('sustituir y restaurar un método (pruebas) actúa sobre el cliente vigente', () => {
    const holder = { current: makeClient('a') };
    const proxy = swappableProxy(holder);
    const stub = mock.method(proxy, 'ping', () => 'simulado');
    assert.equal(proxy.ping(), 'simulado');
    stub.mock.restore();
    assert.equal(proxy.ping(), 'a');
  });
});
