import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { Harness, bootstrap } from '../test/harness';

describe('cola duradera de auditoría con corte de base de datos (PostgreSQL real)', () => {
  let h: Harness;
  let database: typeof import('./prisma.js');
  let audit: typeof import('./audit-outbox.js');
  before(async () => {
    process.env.OUTBOX_BUDGET_MS = '1500';
    h = await bootstrap();
    database = await import('./prisma.js');
    audit = await import('./audit-outbox.js');
  });
  after(async () => {
    await h.stop();
  });

  const countByType = (eventType: string) => h.prisma.iamEvent.count({ where: { EventType: eventType } });

  test('con la base disponible el evento se escribe una sola vez con su op_id', async () => {
    await audit.recordAuditEvent({ userId: null, eventType: 'outbox_ok', metadata: { n: 1 } });
    assert.equal(await countByType('outbox_ok'), 1);
    assert.equal((await h.prisma.iamEvent.findFirstOrThrow({ where: { EventType: 'outbox_ok' } })).OpId === null, false);
    assert.equal(audit.auditOutboxStats().pending, 0);
  });

  test('corte y recuperación: los eventos se aceptan sin nodo activo y se aplican una sola vez al volver', async () => {
    const good = database.currentDatabaseUrl();
    database.replaceDatabaseUrl(good.replace(/@[^/]+\//, '@127.0.0.1:1/'), 1);
    for (let i = 0; i < 3; i++) await audit.recordAuditEvent({ userId: null, eventType: 'outbox_cut', metadata: { i } });
    assert.equal(audit.auditOutboxStats().pending, 3);

    database.replaceDatabaseUrl(good, 1);
    await audit.drainAuditOutbox();
    await audit.drainAuditOutbox();
    assert.equal(audit.auditOutboxStats().pending, 0);
    const rows = await h.prisma.iamEvent.findMany({ where: { EventType: 'outbox_cut' }, orderBy: { Id: 'asc' } });
    assert.deepEqual(rows.map((row) => (row.Metadata as { i: number }).i), [0, 1, 2]);
  });

  test('repetir la misma op_id no duplica el evento', async () => {
    const opId = '11111111-1111-4111-8111-111111111111';
    const row = { OpId: opId, UserId: null, EventType: 'outbox_dup', Metadata: {} };
    await h.prisma.iamEvent.createMany({ data: [row], skipDuplicates: true });
    await h.prisma.iamEvent.createMany({ data: [row], skipDuplicates: true });
    assert.equal(await countByType('outbox_dup'), 1);
  });
});
