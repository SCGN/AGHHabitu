import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { POOL_SETTING_DEFINITIONS, clientGraceMs, poolSettingsSchema, retryDelaysMs, sameSettings, setPoolSettings, withPoolParams } from './pool-settings';
import { createPoolSettingsSync } from './pool-settings-sync';

afterEach(() => setPoolSettings({}));

describe('ajustes de conexión a la base de datos', () => {
  test('el esquema acepta enteros en rango y rechaza fuera de rango, decimales y claves desconocidas', () => {
    assert.ok(poolSettingsSchema.safeParse({ connectionLimit: 5, retryAttempts: 0 }).success);
    assert.ok(poolSettingsSchema.safeParse({}).success);
    assert.ok(!poolSettingsSchema.safeParse({ connectionLimit: 0 }).success);
    assert.ok(!poolSettingsSchema.safeParse({ connectionLimit: 201 }).success);
    assert.ok(!poolSettingsSchema.safeParse({ poolTimeoutSeconds: 1.5 }).success);
    assert.ok(!poolSettingsSchema.safeParse({ statement_cache_size: 5 }).success);
  });

  test('withPoolParams añade solo los ajustes de la URL y conserva el resto de parámetros', () => {
    const url = withPoolParams('postgresql://u:p@db.example:5434/app?sslmode=require&connection_limit=20', {
      connectionLimit: 4,
      poolTimeoutSeconds: 30,
      retryAttempts: 3,
    });
    const params = new URL(url).searchParams;
    assert.equal(params.get('sslmode'), 'require');
    assert.equal(params.get('connection_limit'), '4');
    assert.equal(params.get('pool_timeout'), '30');
    assert.equal(params.has('retryAttempts'), false);
  });

  test('sin ajustes la URL no cambia de parámetros y una URL inválida se devuelve tal cual', () => {
    const url = 'postgresql://u:p@db.example:5434/app?connection_limit=20';
    assert.equal(new URL(withPoolParams(url, {})).searchParams.get('connection_limit'), '20');
    assert.equal(withPoolParams('no es una url', { connectionLimit: 3 }), 'no es una url');
  });

  test('sin ajuste ni límite en la URL se aplica el tope por defecto; el de la URL y el del Owner mandan', () => {
    const limitOf = (url: string, settings = {}) => new URL(withPoolParams(url, settings)).searchParams.get('connection_limit');
    assert.equal(limitOf('postgresql://u:p@db.example:5434/app'), String(POOL_SETTING_DEFINITIONS.connectionLimit.defaultValue));
    assert.equal(limitOf('postgresql://u:p@db.example:5434/app?connection_limit=20'), '20');
    assert.equal(limitOf('postgresql://u:p@db.example:5434/app?connection_limit=20', { connectionLimit: 3 }), '3');
    assert.equal(limitOf('postgresql://u:p@db.example:5434/app', { connectionLimit: 8 }), '8');
  });

  test('sameSettings ignora el orden de las claves', () => {
    assert.equal(sameSettings({ connectionLimit: 4, retryAttempts: 1 }, { retryAttempts: 1, connectionLimit: 4 }), true);
    assert.equal(sameSettings({ connectionLimit: 4 }, { connectionLimit: 5 }), false);
    assert.equal(sameSettings({}, {}), true);
  });

  test('los reintentos y la gracia usan los valores por defecto y obedecen al ajuste', () => {
    assert.deepEqual(retryDelaysMs(), [150, 600]);
    assert.equal(clientGraceMs(), 30_000);
    setPoolSettings({ retryAttempts: 3, retryBaseDelayMs: 100, clientGraceSeconds: 5 });
    assert.deepEqual(retryDelaysMs(), [100, 400, 1600]);
    assert.equal(clientGraceMs(), 5000);
    setPoolSettings({ retryAttempts: 0 });
    assert.deepEqual(retryDelaysMs(), []);
  });
});

describe('sincronización de los ajustes con el host', () => {
  const noop = () => undefined;

  test('aplica los ajustes nuevos una sola vez y no repite si no cambian', async () => {
    const applied: unknown[] = [];
    const sync = createPoolSettingsSync({
      fetch: async () => ({ connectionLimit: 3 }),
      apply: (settings) => {
        applied.push(settings);
        setPoolSettings(settings);
      },
      info: noop,
      warn: noop,
    });
    await sync.refresh();
    await sync.refresh();
    assert.deepEqual(applied, [{ connectionLimit: 3 }]);
  });

  test('una respuesta inválida no se aplica', async () => {
    const warnings: string[] = [];
    const sync = createPoolSettingsSync({
      fetch: async () => ({ connectionLimit: 9999 }),
      apply: () => assert.fail('no debe aplicar ajustes inválidos'),
      info: noop,
      warn: (message) => warnings.push(message),
    });
    await sync.refresh();
    assert.equal(warnings.length, 1);
  });

  test('volver a un host sin ajustes restablece los valores por defecto', async () => {
    setPoolSettings({ connectionLimit: 3 });
    let applied: unknown;
    const sync = createPoolSettingsSync({ fetch: async () => ({}), apply: (settings) => (applied = settings), info: noop, warn: noop });
    await sync.refresh();
    assert.deepEqual(applied, {});
  });
});
