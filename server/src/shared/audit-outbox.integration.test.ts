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

  test('toda escritura de negocio durante el corte se encola y se aplica al volver; las transacciones no', async () => {
    audit.startAuditOutbox();
    try {
      await h.prisma.projectRef.create({ data: { Id: 'q-update', OrgId: 'o', Name: 'antes', Slug: 's-q-update' } });
      await h.prisma.projectRef.create({ data: { Id: 'q-delete', OrgId: 'o', Name: 'antes', Slug: 's-q-delete' } });
      const good = database.currentDatabaseUrl();
      database.replaceDatabaseUrl(good.replace(/@[^/]+\//, '@127.0.0.1:1/'), 1);

      await h.prisma.projectRef.create({ data: { Id: 'q-create', OrgId: 'o', Name: 'nuevo', Slug: 's-q-create' } });
      await h.prisma.projectRef.update({ where: { Id: 'q-update' }, data: { Name: 'despues' } });
      await h.prisma.projectRef.delete({ where: { Id: 'q-delete' } });
      await assert.rejects(h.prisma.$transaction(async (tx) => tx.projectRef.update({ where: { Id: 'q-update' }, data: { Name: 'tx' } })));
      assert.equal(audit.auditOutboxStats().pending, 3);

      database.replaceDatabaseUrl(good, 1);
      await audit.drainAuditOutbox();
      await audit.drainAuditOutbox();
      assert.equal(audit.auditOutboxStats().pending, 0);
      const rows = Object.fromEntries((await h.prisma.projectRef.findMany()).map((row) => [row.Id, row.Name]));
      assert.equal(rows['q-create'], 'nuevo');
      assert.equal(rows['q-update'], 'despues');
      assert.equal('q-delete' in rows, false);
    } finally {
      audit.stopAuditOutbox();
    }
  });
});
