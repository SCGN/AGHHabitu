import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { EVENT_TYPES } from '../../platform/contracts';
import { Harness, bootstrap } from '../../test/harness';
import { deliverEvent } from '../../test/platform-testing';

describe('aprovisionamiento desde GradualHQ por el bus de eventos (PostgreSQL real)', () => {
  let h: Harness;
  before(async () => {
    h = await bootstrap();
  });
  after(async () => {
    await h.stop();
  });

  const send = (type: string, orgId: string, payload: Record<string, unknown>) => deliverEvent(h.app, { type, orgId, payload });
  const createUser = (id = randomUUID()) =>
    h.prisma.iamUser.create({ data: { Id: id, Email: `${id}@example.com`, EmailNormalized: `${id}@example.com`, DisplayName: 'Ana', Status: 'active', EmailVerifiedAt: new Date() } });
  const createAccount = async (ownerId: string, name = 'Acme') => {
    const account = await h.prisma.iamAccount.create({ data: { Name: name, CreatedBy: ownerId } });
    await h.prisma.iamAccountMember.create({ data: { AccountId: account.Id, UserId: ownerId, Role: 'admin', IsPrimary: true } });
    return account;
  };

  test('organization.upserted cambia el nombre de la cuenta; si no existe aquí, no hace nada', async () => {
    const owner = await createUser();
    const account = await createAccount(owner.Id);
    assert.equal((await send(EVENT_TYPES.organizationUpserted, account.Id, { orgId: account.Id, name: 'Acme Corp', slug: 'acme' })).statusCode, 200);
    assert.equal((await h.prisma.iamAccount.findUniqueOrThrow({ where: { Id: account.Id } })).Name, 'Acme Corp');
    const unknown = randomUUID();
    assert.equal((await send(EVENT_TYPES.organizationUpserted, unknown, { orgId: unknown, name: 'X', slug: 'x' })).statusCode, 200);
    assert.equal(await h.prisma.iamAccount.count({ where: { Id: unknown } }), 0, 'las cuentas solo se crean al traspasar la sesión');
  });

  test('member.upserted da de alta o cambia el rol (owner/admin → admin, member → user, viewer → viewer) y reactiva a quien salió', async () => {
    const owner = await createUser();
    const other = await createUser();
    const account = await createAccount(owner.Id);
    const upsert = (role: string) => send(EVENT_TYPES.memberUpserted, account.Id, { orgId: account.Id, userId: other.Id, email: other.Email, role });
    const roleOf = async () => (await h.prisma.iamAccountMember.findUniqueOrThrow({ where: { AccountId_UserId: { AccountId: account.Id, UserId: other.Id } } })).Role;

    assert.equal((await upsert('member')).statusCode, 200);
    assert.equal(await roleOf(), 'user');
    await upsert('admin');
    assert.equal(await roleOf(), 'admin');
    await upsert('viewer');
    assert.equal(await roleOf(), 'viewer');

    await send(EVENT_TYPES.memberRemoved, account.Id, { orgId: account.Id, userId: other.Id });
    assert.ok((await h.prisma.iamAccountMember.findUniqueOrThrow({ where: { AccountId_UserId: { AccountId: account.Id, UserId: other.Id } } })).RemovedAt);
    await upsert('member');
    assert.equal((await h.prisma.iamAccountMember.findUniqueOrThrow({ where: { AccountId_UserId: { AccountId: account.Id, UserId: other.Id } } })).RemovedAt, null);
  });

  test('member.upserted de alguien que aún no ha entrado aquí no crea ningún usuario', async () => {
    const owner = await createUser();
    const account = await createAccount(owner.Id);
    const stranger = randomUUID();
    assert.equal((await send(EVENT_TYPES.memberUpserted, account.Id, { orgId: account.Id, userId: stranger, email: 'x@example.com', role: 'member' })).statusCode, 200);
    assert.equal(await h.prisma.iamUser.count({ where: { Id: stranger } }), 0);
  });

  test('organization.purged deja la cuenta en la papelera y es idempotente', async () => {
    const owner = await createUser();
    const account = await createAccount(owner.Id);
    for (let i = 0; i < 2; i++) assert.equal((await send(EVENT_TYPES.organizationPurged, account.Id, { orgId: account.Id })).statusCode, 200);
    const stored = await h.prisma.iamAccount.findUniqueOrThrow({ where: { Id: account.Id } });
    assert.equal(stored.Status, 'trashed');
    assert.equal(stored.TrashReason, 'user_deleted');
  });

  test('user.purged borra al usuario y su cuenta en solitario; si la cuenta tiene más miembros, pasa a otro', async () => {
    const solo = await createUser();
    const soloAccount = await createAccount(solo.Id, 'Solo');
    assert.equal((await send(EVENT_TYPES.userPurged, soloAccount.Id, { userId: solo.Id })).statusCode, 200);
    assert.equal(await h.prisma.iamUser.count({ where: { Id: solo.Id } }), 0);
    assert.equal(await h.prisma.iamAccount.count({ where: { Id: soloAccount.Id } }), 0);

    const founder = await createUser();
    const heir = await createUser();
    const shared = await createAccount(founder.Id, 'Compartida');
    await h.prisma.iamAccountMember.create({ data: { AccountId: shared.Id, UserId: heir.Id, Role: 'user' } });
    assert.equal((await send(EVENT_TYPES.userPurged, shared.Id, { userId: founder.Id })).statusCode, 200);
    assert.equal(await h.prisma.iamUser.count({ where: { Id: founder.Id } }), 0);
    assert.equal((await h.prisma.iamAccount.findUniqueOrThrow({ where: { Id: shared.Id } })).CreatedBy, heir.Id);
    assert.equal((await send(EVENT_TYPES.userPurged, shared.Id, { userId: founder.Id })).statusCode, 200, 'repetido: no falla');
  });
});
