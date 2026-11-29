import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { trustProxy } from './trust-proxy';

const parse = (value: string | undefined) => trustProxy('true').parse(value);

describe('TRUST_PROXY', () => {
  test('por defecto confía en la cadena de proxies, como hasta ahora', () => assert.equal(parse(undefined), true));
  test('acepta true y false', () => {
    assert.equal(parse('false'), false);
    assert.equal(parse('true'), true);
  });
  test('un número son los saltos de proxy de confianza', () => assert.equal(parse('2'), 2));
  test('una lista son las IP o redes de confianza', () => assert.deepEqual(parse('loopback, 10.0.0.0/8'), ['loopback', '10.0.0.0/8']));
});
