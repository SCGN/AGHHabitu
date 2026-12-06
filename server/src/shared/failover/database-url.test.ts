import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { withConfiguredParams } from './database-url';

describe('parámetros de la URL de la base activa', () => {
  test('añade sslmode de la URL configurada cuando AGHFailover no lo envía', () => {
    const url = withConfiguredParams('postgresql://u:p@nodo.test:54321/agh', 'postgresql://x:y@otro.test:5434/agh?sslmode=require');
    assert.equal(new URL(url).searchParams.get('sslmode'), 'require');
    assert.equal(new URL(url).hostname, 'nodo.test');
  });

  test('un parámetro que ya trae AGHFailover no se pisa', () => {
    const url = withConfiguredParams('postgresql://u:p@nodo.test/agh?sslmode=disable', 'postgresql://x:y@otro.test/agh?sslmode=require');
    assert.equal(new URL(url).searchParams.get('sslmode'), 'disable');
  });

  test('sin URL configurada o con una inválida deja la activa intacta', () => {
    assert.equal(withConfiguredParams('postgresql://u:p@nodo.test/agh', undefined), 'postgresql://u:p@nodo.test/agh');
    assert.equal(withConfiguredParams('postgresql://u:p@nodo.test/agh', 'no es una url'), 'postgresql://u:p@nodo.test/agh');
  });
});
