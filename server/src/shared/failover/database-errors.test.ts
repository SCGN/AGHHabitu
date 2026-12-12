import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifyDatabaseError, needsActiveNodeRefresh, sqlStateOf } from './database-errors';
import { retryWithinBudget } from './retry-within-budget';

const withState = (code: string, message = 'fallo') => Object.assign(new Error(message), { code });
const prismaUnknown = (state: string) => new Error(`Invalid \`prisma.x.create()\` invocation: Raw query failed. Code: \`${state}\`. Message: \`ERROR\``);

describe('classifyDatabaseError', () => {
  it('conexión / failover: 25006, 57Pxx, 08xxx, red y Prisma', () => {
    for (const code of ['25006', '57P01', '57P02', '57P03', '08000', '08001', '08003', '08006', 'ECONNRESET', 'ECONNREFUSED', 'P1001', 'P1017']) {
      assert.equal(classifyDatabaseError(withState(code)), 'connection', code);
    }
    assert.equal(classifyDatabaseError(new Error('cannot execute INSERT in a read-only transaction')), 'connection');
  });

  it('concurrencia, datos, credenciales y saturación', () => {
    assert.equal(classifyDatabaseError(withState('40001')), 'concurrency');
    assert.equal(classifyDatabaseError(withState('40P01')), 'concurrency');
    assert.equal(classifyDatabaseError(withState('23505')), 'data');
    assert.equal(classifyDatabaseError(withState('22001')), 'data');
    assert.equal(classifyDatabaseError(withState('P2002')), 'data');
    assert.equal(classifyDatabaseError(withState('28P01')), 'credentials');
    assert.equal(classifyDatabaseError(withState('3D000')), 'credentials');
    assert.equal(classifyDatabaseError(new Error('password authentication failed for user "x"')), 'credentials');
    assert.equal(classifyDatabaseError(withState('53300')), 'capacity');
  });

  it('lee el SQLSTATE del mensaje de Prisma y de meta.code', () => {
    assert.equal(sqlStateOf(prismaUnknown('25006')), '25006');
    assert.equal(classifyDatabaseError(prismaUnknown('40001')), 'concurrency');
    assert.equal(sqlStateOf(Object.assign(new Error('x'), { code: 'P2010', meta: { code: '23505' } })), '23505');
  });

  it('errores desconocidos no son reintentables y solo conexión/credenciales renuevan el nodo', () => {
    assert.equal(classifyDatabaseError(new Error('boom')), 'other');
    assert.equal(classifyDatabaseError(null), 'other');
    assert.equal(needsActiveNodeRefresh(withState('28P01')), true);
    assert.equal(needsActiveNodeRefresh(withState('57P01')), true);
    assert.equal(needsActiveNodeRefresh(withState('23505')), false);
    assert.equal(needsActiveNodeRefresh(withState('40001')), false);
  });
});

describe('retryWithinBudget', () => {
  const clock = () => {
    let t = 0;
    return { now: () => t, sleep: async (ms: number) => void (t += ms) };
  };

  it('reintenta por tiempo total (≥ 60 s) y acaba triunfando', async () => {
    const { now, sleep } = clock();
    let calls = 0;
    const result = await retryWithinBudget(
      async () => {
        calls += 1;
        if (now() < 70_000) throw withState('57P01');
        return 'ok';
      },
      { budgetMs: 150_000, now, sleep, random: () => 0 },
    );
    assert.equal(result, 'ok');
    assert.ok(calls > 8);
  });

  it('se rinde al agotar el presupuesto', async () => {
    const { now, sleep } = clock();
    await assert.rejects(retryWithinBudget(async () => Promise.reject(withState('ECONNREFUSED')), { budgetMs: 60_000, now, sleep, random: () => 0 }), { code: 'ECONNREFUSED' });
    assert.ok(now() >= 60_000 && now() <= 61_000);
  });

  it('no reintenta datos ni credenciales', async () => {
    for (const code of ['23505', '28P01', 'XX000']) {
      let calls = 0;
      await assert.rejects(retryWithinBudget(async () => { calls += 1; throw withState(code); }, { budgetMs: 60_000, sleep: async () => undefined }));
      assert.equal(calls, 1, code);
    }
  });

  it('reintenta concurrencia y avisa en cada reintento', async () => {
    let calls = 0;
    let notified = 0;
    await retryWithinBudget(async () => { if (++calls < 3) throw withState('40P01'); }, { budgetMs: 10_000, sleep: async () => undefined, onRetry: () => void (notified += 1) });
    assert.equal(calls, 3);
    assert.equal(notified, 2);
  });
});
