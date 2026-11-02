import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import Fastify from 'fastify';
import { defaultCapabilities, EVENT_TYPES, implicitAppRole } from './platform/contracts';
import { errorHandler, eventsReceiverPlugin } from './platform';
import { deliverEvent, signTestToken } from './test/platform-testing';
import { Harness, ORG, OTHER_ORG, bootstrap } from './test/harness';

const PREFIX = `/api/v1/organizations/${ORG.slug}`;
type Who = { userId: string; role?: string; caps?: string[] };
type Action = 'view' | 'create' | 'edit' | 'delete' | 'execute';

describe('Habitu: acciones y rol de proyecto (details del host), matriz rol × endpoint, eventos y hardening', () => {
  let h: Harness;
  const ana: Who = { userId: 'u-ana' };
  const bob: Who = { userId: 'u-bob' };
  const admin: Who = { userId: 'u-admin', role: 'admin' };

  const call = (who: Who, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
    h.app.inject({ method, url: `${PREFIX}${url}`, headers: h.auth(who), payload: payload as object });
  const create = async (who: Who, url: string, payload: unknown) => {
    const res = await call(who, 'POST', url, payload);
    assert.equal(res.statusCode, 201, res.body);
    return res.json().data as { Id: string };
  };
  const clearAccess = async () => (await import('./shared/services.js')).services().kit.access.clear();
  const grant = async (who: Who, projectId: string, role: 'admin' | 'member' | null, actions: Action[]) => {
    h.host.state.projectAccess.set(`${who.userId}|${projectId}`, actions.includes('edit') || role === 'admin' ? 'edit' : 'view');
    h.host.state.projectDetails.set(`${who.userId}|${projectId}`, { role, actions });
    await clearAccess();
  };

  before(async () => {
    h = await bootstrap();
  });
  after(async () => {
    await h.stop();
  });
  beforeEach(async () => {
    h.kanban.state.cards.clear();
    h.host.state.rules.clear();
    h.host.state.projectAccess.clear();
    h.host.state.projectDetails.clear();
    h.host.state.activities.length = 0;
    h.host.state.down = false;
    await clearAccess();
    await h.prisma.$executeRawUnsafe(
      'TRUNCATE weekly_actions, xp_events, area_rank_events, wins, journal_entries, habit_checkins, habits, goal_key_results, goals, area_projects, area_snapshots, areas, project_refs, processed_events CASCADE',
    );
  });

  async function projectGoal(owner: Who = ana) {
    const projectId = randomUUID();
    await h.seedProject(projectId);
    await grant(owner, projectId, 'member', ['view', 'create', 'edit', 'delete', 'execute']);
    const area = await create(owner, '/areas', { name: 'Trabajo' });
    const goal = await create(owner, '/goals', { title: 'Lanzar', type: 'anual', areaId: area.Id, projectId });
    return { projectId, area, goal };
  }

  test('details: el admin del proyecto gestiona los objetivos de su proyecto aunque no sea el creador del área; un miembro sin ser creador, no', async () => {
    const { projectId, goal } = await projectGoal();
    await grant(bob, projectId, 'member', ['view', 'create', 'edit', 'delete', 'execute']);
    assert.equal((await call(bob, 'PATCH', `/goals/${goal.Id}`, { title: 'x' })).json().error?.code, 'OWNERSHIP_REQUIRED');

    await grant(bob, projectId, 'admin', ['view', 'create', 'edit', 'delete', 'execute']);
    assert.equal((await call(bob, 'PATCH', `/goals/${goal.Id}`, { title: 'del admin del proyecto' })).statusCode, 200);
    assert.equal((await call(bob, 'DELETE', `/goals/${goal.Id}`)).statusCode, 200);
  });

  test('details: las acciones del proyecto se exigen además de la capacidad (create/edit/delete sobre objetivos y KR)', async () => {
    const { projectId, area, goal } = await projectGoal();
    const kr = await create(ana, `/goals/${goal.Id}/key-results`, { title: 'km' });

    await grant(ana, projectId, 'member', ['view', 'create', 'edit']);
    assert.equal((await call(ana, 'PATCH', `/goals/${goal.Id}`, { title: 'ok' })).statusCode, 200);
    for (const [method, url] of [['DELETE', `/goals/${goal.Id}`], ['DELETE', `/goals/${goal.Id}/key-results/${kr.Id}`]] as const) {
      const res = await call(ana, method, url);
      assert.equal(res.statusCode, 403, url);
      assert.equal(res.json().error.code, 'PROJECT_ACTION_REQUIRED');
    }

    await grant(ana, projectId, 'member', ['view', 'delete']);
    assert.equal((await call(ana, 'PATCH', `/goals/${goal.Id}`, { title: 'no' })).json().error.code, 'PROJECT_ACTION_REQUIRED');
    assert.equal((await call(ana, 'POST', `/goals/${goal.Id}/key-results`, { title: 'no' })).json().error.code, 'PROJECT_ACTION_REQUIRED');
    assert.equal((await call(ana, 'POST', '/goals', { title: 'nuevo', type: 'anual', areaId: area.Id, projectId })).json().error.code, 'PROJECT_ACTION_REQUIRED');
    assert.equal((await call(ana, 'DELETE', `/goals/${goal.Id}/key-results/${kr.Id}`)).statusCode, 200);
    assert.equal((await call(ana, 'DELETE', `/goals/${goal.Id}`)).statusCode, 200);
  });

  test('details: completar una acción semanal de un proyecto exige execute; editarla, edit; borrarla, delete', async () => {
    const projectId = randomUUID();
    await h.seedProject(projectId);
    await grant(ana, projectId, 'member', ['view', 'create', 'edit', 'delete', 'execute']);
    const area = await create(ana, '/areas', { name: 'Trabajo' });
    const action = await create(ana, '/weekly-actions', { areaId: area.Id, title: 'Revisar', weekNumber: 10, year: 2026, projectId });

    await grant(ana, projectId, 'member', ['view', 'edit']);
    assert.equal((await call(ana, 'PUT', `/weekly-actions/${action.Id}`, { isCompleted: true })).json().error.code, 'PROJECT_ACTION_REQUIRED');
    assert.equal((await call(ana, 'PUT', `/weekly-actions/${action.Id}`, { title: 'Revisar bien' })).statusCode, 200);
    assert.equal((await call(ana, 'DELETE', `/weekly-actions/${action.Id}`)).json().error.code, 'PROJECT_ACTION_REQUIRED');

    await grant(ana, projectId, 'member', ['view', 'execute', 'delete']);
    assert.equal((await call(ana, 'PUT', `/weekly-actions/${action.Id}`, { isCompleted: true })).statusCode, 200);
    assert.equal((await call(ana, 'DELETE', `/weekly-actions/${action.Id}`)).statusCode, 200);
  });

  test('details ausentes (host anterior): se conserva el comportamiento por nivel; solo edit permite escribir en el proyecto', async () => {
    const { projectId, goal } = await projectGoal();
    h.host.state.projectDetails.clear();
    h.host.state.projectAccess.set(`${ana.userId}|${projectId}`, 'view');
    await clearAccess();
    assert.equal((await call(ana, 'PATCH', `/goals/${goal.Id}`, { title: 'x' })).json().error.code, 'PROJECT_ACTION_REQUIRED');
    h.host.state.projectAccess.set(`${ana.userId}|${projectId}`, 'edit');
    await clearAccess();
    assert.equal((await call(ana, 'PATCH', `/goals/${goal.Id}`, { title: 'x' })).statusCode, 200);
  });

  test('H-08 un token sin caps no concede capacidades (antes recibía las del rol por defecto)', async () => {
    const token = signTestToken(h.keys.privateKey, 'gradualhq-habitu', { userId: 'u-old', email: 'old@e.co', orgId: ORG.id, orgSlug: ORG.slug, role: 'member' });
    const headers = { authorization: `Bearer ${token}` };
    assert.equal((await h.app.inject({ method: 'GET', url: `${PREFIX}/areas`, headers })).statusCode, 403);
    assert.equal((await h.app.inject({ method: 'POST', url: `${PREFIX}/areas`, headers, payload: { name: 'x' } })).statusCode, 403);
  });

  test('matriz rol × endpoint: viewer y customer solo leen; user y developer escriben lo suyo; la configuración de XP es solo de administradores', async () => {
    const roles = ['admin', 'developer', 'user', 'viewer', 'customer'] as const;
    const orgRoleOf = (r: string) => (r === 'admin' ? 'admin' : 'member');
    const asRole = (role: (typeof roles)[number]): Who => ({ userId: `u-${role}`, role: orgRoleOf(role), caps: defaultCapabilities('gradualhq-habitu', role === 'admin' ? 'admin' : role) });
    const writable = new Set(['admin', 'developer', 'user']);

    for (const role of roles) {
      const who = asRole(role);
      assert.equal(implicitAppRole(orgRoleOf(role)) === 'admin', role === 'admin');
      for (const url of ['/areas', '/goals', '/habits', '/journal', '/wins', '/growth/export', '/rank-config']) {
        assert.equal((await call(who, 'GET', url)).statusCode, 200, `${role} GET ${url}`);
      }
      const area = writable.has(role) ? await create(who, '/areas', { name: `A-${role}` }) : null;
      const writes: [string, string, unknown][] = [
        ['POST', '/areas', { name: 'x' }],
        ['POST', '/goals', { title: 'x', type: 'anual', areaId: area?.Id ?? randomUUID() }],
        ['POST', '/habits', { areaId: area?.Id ?? randomUUID(), title: 'x' }],
        ['POST', '/journal', { content: 'x' }],
        ['POST', '/wins', { cardTitle: 'x' }],
        ['POST', '/weekly-actions', { areaId: area?.Id ?? randomUUID(), title: 'x', weekNumber: 10, year: 2026 }],
      ];
      for (const [method, url, body] of writes) {
        const res = await call(who, method as 'POST', url, body);
        assert.equal(res.statusCode === 201, writable.has(role), `${role} ${method} ${url} → ${res.statusCode}`);
        if (!writable.has(role)) assert.equal(res.json().error.code, 'CAPABILITY_REQUIRED', `${role} ${url}`);
      }
      const xp = await call(who, 'PUT', '/rank-config', {});
      assert.equal(xp.statusCode === 200, role === 'admin', `${role} PUT /rank-config → ${xp.statusCode}`);
    }
  });

  test('H-13 el 503 por host de permisos caído no filtra el error de red', async () => {
    const area = await create(admin, '/areas', { name: 'Finanzas' });
    h.host.state.down = true;
    const res = await call(bob, 'GET', `/areas/${area.Id}`);
    h.host.state.down = false;
    assert.equal(res.statusCode, 503);
    assert.doesNotMatch(res.body, /ECONNREFUSED|fetch|host\.test/i);
  });

  test('H-14 editar y borrar áreas y objetivos deja rastro en el ActivityLog del host', async () => {
    const area = await create(ana, '/areas', { name: 'Salud' });
    const goal = await create(ana, '/goals', { title: 'Correr', type: 'anual', areaId: area.Id });
    await call(ana, 'PUT', `/areas/${area.Id}`, { name: 'Salud+' });
    await call(ana, 'DELETE', `/goals/${goal.Id}`);
    await call(ana, 'DELETE', `/areas/${area.Id}`);
    const log = h.host.state.activities.map((a) => `${a.entityType}:${a.action}:${a.actorId}`);
    assert.deepEqual(log, ['AREA:update:u-ana', 'GOAL:delete:u-ana', 'AREA:delete:u-ana']);
  });

  test('H-11 un project.upserted con orgId distinto al del sobre se ignora; project.purged solo borra en la organización del evento', async () => {
    const projectId = randomUUID();
    await h.seedProject(projectId);
    const upsert = await h.event(EVENT_TYPES.projectUpserted, { projectId, orgId: OTHER_ORG.id, name: 'Secuestrado', slug: 's', prefix: 'PRJ' }, ORG.id);
    assert.equal(upsert.statusCode, 200);
    assert.notEqual((await h.prisma.projectRef.findUniqueOrThrow({ where: { Id: projectId } })).Name, 'Secuestrado');
    assert.equal((await h.prisma.projectRef.findUniqueOrThrow({ where: { Id: projectId } })).OrgId, ORG.id);

    await h.event(EVENT_TYPES.projectPurged, { projectId }, OTHER_ORG.id);
    assert.equal(await h.prisma.projectRef.count({ where: { Id: projectId } }), 1);
    await h.event(EVENT_TYPES.projectPurged, { projectId }, ORG.id);
    assert.equal(await h.prisma.projectRef.count({ where: { Id: projectId } }), 0);
  });

  test('eventos: si el manejador falla se libera el id y el reintento del host se procesa (también project.purged)', async () => {
    const claimed = new Set<string>();
    let failures = 1;
    const app = Fastify();
    app.setErrorHandler(errorHandler);
    await app.register(eventsReceiverPlugin, {
      inbound: (await import('./shared/services.js')).services().inbound,
      store: { claim: async (id) => !claimed.has(id) && (claimed.add(id), true), release: async (id) => void claimed.delete(id) },
      handlers: {
        [EVENT_TYPES.projectPurged]: async () => {
          if (failures-- > 0) throw new Error('fallo transitorio');
        },
      },
      path: '/api/v1/internal/events',
    });
    await app.ready();

    const event = { id: 'evt-purge-1', type: EVENT_TYPES.projectPurged, orgId: ORG.id, payload: { projectId: randomUUID() } };
    assert.equal((await deliverEvent(app, event)).statusCode, 500);
    assert.equal(claimed.has(event.id), false, 'el claim se libera tras el fallo');
    assert.equal((await deliverEvent(app, event)).statusCode, 200);
    assert.equal((await deliverEvent(app, event)).json().status, 'duplicate');
    await app.close();

    const { services } = await import('./shared/services.js');
    assert.equal(await services().idempotency.claim('evt-x'), true);
    await services().idempotency.release('evt-x');
    assert.equal(await services().idempotency.claim('evt-x'), true);
  });
});
