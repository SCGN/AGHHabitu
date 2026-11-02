import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import { EVENT_TYPES } from './platform/contracts';
import { hostSignedHeaders, signTestToken } from './test/platform-testing';
import { Harness, ORG, OTHER_ORG, bootstrap } from './test/harness';

const PREFIX = `/api/v1/organizations/${ORG.slug}`;

describe('GradualHQ Habitu: áreas, objetivos, acciones semanales y enlace con Kanban (PostgreSQL real)', () => {
  let h: Harness;
  const ana = { userId: 'u-ana' };

  const call = (who: { userId: string; role?: string; caps?: string[] } | null, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown, prefix = PREFIX) =>
    h.app.inject({ method, url: `${prefix}${url}`, headers: who ? h.auth(who) : {}, payload: payload as object });

  async function makeArea(name = 'Salud') {
    const res = await call(ana, 'POST', '/areas', { name });
    assert.equal(res.statusCode, 201, res.body);
    return res.json().data as { Id: string };
  }
  async function makeGoal(areaId: string, extra: Record<string, unknown> = {}) {
    const res = await call(ana, 'POST', '/goals', { title: 'Correr 10k', type: 'anual', areaId, ...extra });
    assert.equal(res.statusCode, 201, res.body);
    return res.json().data as { Id: string };
  }
  async function makeAction(areaId: string, extra: Record<string, unknown> = {}) {
    const res = await call(ana, 'POST', '/weekly-actions', { areaId, title: 'Entrenar', weekNumber: 10, year: 2026, ...extra });
    assert.equal(res.statusCode, 201, res.body);
    return res.json().data as { Id: string };
  }

  before(async () => {
    h = await bootstrap();
  });
  after(async () => {
    await h.stop();
  });

  beforeEach(async () => {
    h.kanban.state.cards.clear();
    h.kanban.state.archivedByGoal.clear();
    h.kanban.state.actionSyncs.length = 0;
    h.kanban.state.events.length = 0;
    h.kanban.state.down = false;
    h.host.state.projectAccess.clear();
    (await import('./shared/services.js')).services().kit.access.clear();
    await h.prisma.$executeRawUnsafe(
      'TRUNCATE weekly_actions, xp_events, area_rank_events, wins, goal_key_results, goals, area_projects, area_snapshots, areas, project_refs, processed_events CASCADE',
    );
  });

  test('sin token → 401; token de otra app (aud distinto) → 401; organización distinta a la del token → 403', async () => {
    assert.equal((await call(null, 'GET', '/areas')).statusCode, 401);
    const foreign = signTestToken(h.keys.privateKey, 'gradualhq-kanban', { userId: 'x', email: 'x@e.co', orgId: ORG.id, orgSlug: ORG.slug, role: 'admin' });
    assert.equal((await h.app.inject({ method: 'GET', url: `${PREFIX}/areas`, headers: { authorization: `Bearer ${foreign}` } })).statusCode, 401);
    assert.equal((await call(ana, 'GET', '/areas', undefined, `/api/v1/organizations/${OTHER_ORG.slug}`)).statusCode, 403);
  });

  test('salud: responde con su propio nombre y la base conectada', async () => {
    assert.equal((await h.app.inject({ method: 'GET', url: '/health' })).json().app, 'GradualHQ Habitu');
    assert.equal((await h.app.inject({ method: 'GET', url: '/api/health' })).json().database, 'CONNECTED');
  });

  test('las áreas son de la organización del token y se listan solo dentro de ella', async () => {
    await makeArea('Salud');
    const list = (await call(ana, 'GET', '/areas')).json().data as { Name: string }[];
    assert.deepEqual(list.map((a) => a.Name), ['Salud']);
  });

  test('roles: Interesados solo consultan; configurar los rangos de XP es solo de Administradores', async () => {
    const area = await makeArea('Salud');
    const viewer = { ...ana, caps: ['growth.view'] };
    assert.equal((await call(viewer, 'GET', '/areas')).statusCode, 200);
    const denied = await call(viewer, 'POST', '/goals', { title: 'No', type: 'anual', areaId: area.Id });
    assert.equal(denied.statusCode, 403);
    assert.equal(denied.json().error.code, 'CAPABILITY_REQUIRED');

    assert.equal((await call(ana, 'PUT', '/rank-config', {})).json().error?.code, 'CAPABILITY_REQUIRED', 'Desarrolladores no configuran XP');
  });

  test('/projects lista los proyectos visibles: los de la organización, sin archivados y filtrados por acceso', async () => {
    const mine = randomUUID();
    const hidden = randomUUID();
    const foreign = randomUUID();
    await h.seedProject(mine);
    await h.seedProject(hidden);
    await h.seedProject(foreign, OTHER_ORG.id);
    h.host.state.projectAccess.set(`${ana.userId}|${mine}`, 'edit');
    (await import('./shared/services.js')).services().kit.access.clear();
    (await import('./modules/projects/projects.routes.js')).resetProjectSync();

    const asMember = (await call(ana, 'GET', '/projects')).json().data as { Id: string }[];
    assert.deepEqual(asMember.map((p) => p.Id), [mine]);
    const asAdmin = (await call({ userId: 'u-admin', role: 'admin' }, 'GET', '/projects')).json().data as { Id: string }[];
    assert.deepEqual(asAdmin.map((p) => p.Id).sort(), [mine, hidden].sort());
  });

  test('un proyecto solo se asigna a un área si es de la organización; el de otra organización es 404', async () => {
    const own = randomUUID();
    const foreign = randomUUID();
    await h.seedProject(own);
    await h.seedProject(foreign, OTHER_ORG.id);
    const area = await makeArea();
    h.host.state.projectAccess.set(`${ana.userId}|${own}`, 'edit');
    const ok =await call(ana, 'POST', `/areas/${area.Id}/projects`, { projectId: own });
    assert.ok([200, 201].includes(ok.statusCode), ok.body);
    assert.equal((await call(ana, 'POST', `/areas/${area.Id}/projects`, { projectId: foreign })).statusCode, 404);
  });

  test('project.purged deshace el vínculo Proyecto–Área y la copia local (idempotente ante reenvíos)', async () => {
    const projectId = randomUUID();
    await h.seedProject(projectId);
    const area = await makeArea();
    await call(ana, 'POST', `/areas/${area.Id}/projects`, { projectId });

    const eventId = randomUUID();
    assert.equal((await h.event(EVENT_TYPES.projectPurged, { projectId }, ORG.id, eventId)).statusCode, 200);
    assert.equal((await h.event(EVENT_TYPES.projectPurged, { projectId }, ORG.id, eventId)).statusCode, 200);
    assert.equal(await h.prisma.areaProject.count(), 0);
    assert.equal(await h.prisma.projectRef.count(), 0);
  });

  test('card.progress_changed calcula el % con la meta, cobra hitos de XP una sola vez y respeta el tope de 100', async () => {
    const area = await makeArea();
    const goal = await makeGoal(area.Id, { progressMode: 'automatic', pointsTarget: 4 });

    const send = (archivedCount: number) => h.event(EVENT_TYPES.cardProgressChanged, { cardId: randomUUID(), goalId: goal.Id, archivedCount });
    assert.equal((await send(2)).statusCode, 200);
    let stored = await h.prisma.goal.findUniqueOrThrow({ where: { Id: goal.Id } });
    assert.equal(stored.Progress, 50);
    assert.equal(stored.ArchivedCards, 2);
    assert.deepEqual(stored.XpMilestonesPaid, [25, 50]);

    await send(2);
    assert.equal(await h.prisma.xpEvent.count({ where: { GoalId: goal.Id } }), 2);

    await send(9);
    stored = await h.prisma.goal.findUniqueOrThrow({ where: { Id: goal.Id } });
    assert.equal(stored.Progress, 100);
    assert.deepEqual(stored.XpMilestonesPaid, [25, 50, 75, 100]);
  });

  test('un objetivo en modo manual no cambia de % por eventos de Kanban, pero recuerda el nº de archivadas', async () => {
    const area = await makeArea();
    const goal = await makeGoal(area.Id, { progress: 30 });
    await h.event(EVENT_TYPES.cardProgressChanged, { cardId: randomUUID(), goalId: goal.Id, archivedCount: 5 });
    const stored = await h.prisma.goal.findUniqueOrThrow({ where: { Id: goal.Id } });
    assert.equal(stored.Progress, 30);
    assert.equal(stored.ArchivedCards, 5);
  });

  test('los puntos ganados se piden a Kanban; si Kanban cae se sirve la última cifra conocida (degradación)', async () => {
    const area = await makeArea();
    const goal = await makeGoal(area.Id, { progressMode: 'automatic', pointsTarget: 10 });
    h.kanban.state.archivedByGoal.set(goal.Id, 3);
    const read = async () => (await call(ana, 'GET', `/goals/${goal.Id}`)).json().data.PointsEarned;

    assert.equal(await read(), 3);
    h.kanban.state.down = true;
    assert.equal(await read(), 3);
  });

  test('borrar un objetivo lo saca de la lista y avisa a Kanban con goal.deleted', async () => {
    const area = await makeArea();
    const goal = await makeGoal(area.Id);
    assert.equal((await call(ana, 'DELETE', `/goals/${goal.Id}`)).statusCode, 200);
    assert.equal((await call(ana, 'GET', `/goals/${goal.Id}`)).statusCode, 404);
    await h.flushEvents();
    const deleted = h.kanban.state.events.filter((e) => e.type === EVENT_TYPES.goalDeleted);
    assert.deepEqual(deleted.map((e) => e.payload), [{ goalId: goal.Id }]);
  });

  test('crear o editar un objetivo avisa a Kanban (goal.upserted) y Kanban puede consultarlo por la ruta interna firmada', async () => {
    const area = await makeArea();
    const goal = await makeGoal(area.Id, { title: 'Leer 12 libros', color: '#112233' });
    await call(ana, 'PATCH', `/goals/${goal.Id}`, { title: 'Leer 15 libros' });

    await h.flushEvents();
    const upserts = h.kanban.state.events.filter((e) => e.type === EVENT_TYPES.goalUpserted).map((e) => e.payload['title']);
    assert.deepEqual(upserts, ['Leer 12 libros', 'Leer 15 libros']);

    /** Consulta reenviada por el relay del host: firmada v2 con el secreto de Habitu y appId = gradualhq. */
    const sign = (payload: unknown, secret?: string) => {
      const body = JSON.stringify(payload);
      const url = '/api/v1/internal/goals/lookup';
      return h.app.inject({ method: 'POST', url, headers: hostSignedHeaders(url, body, secret), payload: body });
    };
    const found = await sign({ orgId: ORG.id, goalIds: [goal.Id] });
    assert.deepEqual(found.json().goals, [{ id: goal.Id, projectId: null, title: 'Leer 15 libros', color: '#112233', status: 'activo', isDeleted: false }]);
    assert.deepEqual((await sign({ orgId: OTHER_ORG.id, goalIds: [goal.Id] })).json().goals, []);
    assert.equal((await sign({ orgId: ORG.id, goalIds: [goal.Id] }, 'otro-secreto-distinto-de-al-menos-32-caracteres')).statusCode, 401);
  });

  test('editar una acción vinculada a una tarjeta la refleja en Kanban (con el actor) y guarda el id de las subtareas creadas', async () => {
    const area = await makeArea();
    const cardId = randomUUID();
    const action = await makeAction(area.Id, { parentCardId: cardId });

    const res = await call(ana, 'PUT', `/weekly-actions/${action.Id}`, {
      title: 'Entrenar fuerte',
      isCompleted: true,
      subtasks: [{ id: 's1', title: 'Calentar', isCompleted: false }],
    });
    assert.equal(res.statusCode, 200, res.body);
    const sync = h.kanban.state.actionSyncs.at(-1)!;
    assert.deepEqual([sync.orgId, sync.actorId, sync.cardId, sync.title, sync.isCompleted], [ORG.id, ana.userId, cardId, 'Entrenar fuerte', true]);
    assert.equal(res.json().data.Subtasks[0].cardId, 'sub-card-0');
  });

  test('si Kanban no responde el cambio de la acción se conserva localmente', async () => {
    const area = await makeArea();
    const action = await makeAction(area.Id, { parentCardId: randomUUID() });
    h.kanban.state.down = true;
    const res = await call(ana, 'PUT', `/weekly-actions/${action.Id}`, { title: 'Sigue aquí' });
    assert.equal(res.statusCode, 200, res.body);
    assert.equal((await h.prisma.weeklyAction.findUniqueOrThrow({ where: { Id: action.Id } })).Title, 'Sigue aquí');
  });

  test('card.updated sincroniza título y estado de la acción vinculada y de sus subtareas', async () => {
    const area = await makeArea();
    const cardId = randomUUID();
    const action = await makeAction(area.Id, { parentCardId: cardId });
    await h.prisma.weeklyAction.update({ where: { Id: action.Id }, data: { Subtasks: [{ id: 's1', title: 'Calentar', isCompleted: false, cardId: 'sub-1' }] } });

    await h.event(EVENT_TYPES.cardUpdated, { cardId, title: 'Renombrada', isDone: true });
    await h.event(EVENT_TYPES.cardUpdated, { cardId: 'sub-1', parentCardId: cardId, isDone: true });
    const stored = await h.prisma.weeklyAction.findUniqueOrThrow({ where: { Id: action.Id } });
    assert.deepEqual([stored.Title, stored.IsCompleted], ['Renombrada', true]);
    assert.equal((stored.Subtasks as { isCompleted: boolean }[])[0].isCompleted, true);
  });

  test('card.updated con isDone crea un único logro en el área del proyecto de la tarjeta (idempotente)', async () => {
    const area = await makeArea();
    const projectId = randomUUID();
    await h.seedProject(projectId);
    h.host.state.projectAccess.set(`${ana.userId}|${projectId}`, 'edit');
    await call(ana, 'POST', `/areas/${area.Id}/projects`, { projectId });
    const cardId = randomUUID();

    for (let i = 0; i < 2; i++) await h.event(EVENT_TYPES.cardUpdated, { cardId, title: 'Publicar', isDone: true, projectId });
    const wins = await h.prisma.win.findMany({ where: { CardId: cardId } });
    assert.deepEqual(wins.map((w) => [w.CardTitle, w.AreaId]), [['Publicar', area.Id]]);
  });

  test('card.deleted y desvincular una subtarea limpian las acciones semanales y las subtareas de objetivos', async () => {
    const area = await makeArea();
    const goal = await makeGoal(area.Id);
    const cardId = randomUUID();
    const action = await makeAction(area.Id, { parentCardId: cardId });
    const subtasks = [{ id: 's1', title: 'A', isCompleted: false, cardId: 'sub-1' }, { id: 's2', title: 'B', isCompleted: false, cardId: 'sub-2' }];
    await h.prisma.weeklyAction.update({ where: { Id: action.Id }, data: { Subtasks: subtasks } });
    await h.prisma.goal.update({ where: { Id: goal.Id }, data: { Subtasks: [{ id: 'g1', title: 'T', isCompleted: false, cardId: 'sub-2' }] } });

    await h.event(EVENT_TYPES.cardUpdated, { cardId: 'sub-1', detachedFromCardId: cardId });
    let stored = await h.prisma.weeklyAction.findUniqueOrThrow({ where: { Id: action.Id } });
    assert.deepEqual((stored.Subtasks as { cardId: string }[]).map((s) => s.cardId), ['sub-2']);

    await h.event(EVENT_TYPES.cardDeleted, { cardId: 'sub-2', parentCardId: cardId, goalId: goal.Id });
    stored = await h.prisma.weeklyAction.findUniqueOrThrow({ where: { Id: action.Id } });
    assert.deepEqual(stored.Subtasks, []);
    assert.deepEqual((await h.prisma.goal.findUniqueOrThrow({ where: { Id: goal.Id } })).Subtasks, []);

    await h.event(EVENT_TYPES.cardDeleted, { cardId });
    assert.equal((await h.prisma.weeklyAction.findUniqueOrThrow({ where: { Id: action.Id } })).ParentCardId, null);
  });

  test('la lista rellena el nombre del proyecto desde la tarjeta cuando la acción antigua no lo guardó', async () => {
    const area = await makeArea();
    const cardId = randomUUID();
    await makeAction(area.Id, { parentCardId: cardId });
    const cardProject = randomUUID();
    h.host.state.projectAccess.set(`${ana.userId}|${cardProject}`, 'view');
    h.kanban.state.cards.set(cardId, { id: cardId, title: 'T', projectId: cardProject, projectName: 'Web', isArchived: false, isCompleted: false, columnIndex: 0, columnCount: 3 });
    const list = (await call(ana, 'GET', '/weekly-actions?weekNumber=10&year=2026')).json().data as { ProjectName: string }[];
    assert.equal(list[0].ProjectName, 'Web');
  });

  test('archivar la semana en curso archiva solo las acciones de esa semana', async () => {
    const area = await makeArea();
    await makeAction(area.Id);
    await makeAction(area.Id, { weekNumber: 11 });
    const { WeeklyActionService } = await import('./modules/weekly-actions/weekly-actions.service.js');
    assert.equal(await WeeklyActionService.archiveCurrentWeekGlobal(new Date(Date.UTC(2026, 2, 8))), 1);
    assert.equal(await h.prisma.weeklyAction.count({ where: { ArchivedAt: null } }), 1);
  });

  test('archivar una semana valida el cuerpo: valores no numéricos u operadores de consulta se rechazan con 400', async () => {
    const area = await makeArea();
    await makeAction(area.Id);
    for (const body of [{ weekNumber: { gt: 0 }, year: 2026 }, { weekNumber: '10', year: 2026 }, { weekNumber: 99, year: 2026 }, {}]) {
      assert.equal((await call(ana, 'POST', '/weekly-actions/archive', body)).statusCode, 400, JSON.stringify(body));
    }
    const ok = await call(ana, 'POST', '/weekly-actions/archive', { weekNumber: 10, year: 2026 });
    assert.equal(ok.json().data.archived, 1);
  });

  test('búsqueda, métricas y papelera federadas responden con el contrato del host', async () => {
    const area = await makeArea();
    await makeGoal(area.Id, { title: 'Correr maratón' });
    const hits = (await call(ana, 'GET', `/search?q=${encodeURIComponent('maratón')}`)).json().hits as { app: string; type: string }[];
    assert.deepEqual(hits.map((x) => [x.app, x.type]), [['gradualhq-habitu', 'goal']]);
    const metrics = (await call(ana, 'GET', '/metrics/summary')).json();
    assert.deepEqual([metrics.app, metrics.counters.totalGoals, metrics.counters.areas], ['gradualhq-habitu', 1, 1]);
    assert.deepEqual((await call(ana, 'GET', '/trash')).json(), { items: [] });
  });

  test('eventos con firma inválida → 401', async () => {
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/v1/internal/events',
      headers: { 'content-type': 'application/json', 'x-gradualhq-signature': 'x', 'x-gradualhq-timestamp': String(Date.now()) },
      payload: '{}',
    });
    assert.equal(res.statusCode, 401);
  });
});
