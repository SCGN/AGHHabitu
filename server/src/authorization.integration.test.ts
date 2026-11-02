import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import { Harness, ORG, OTHER_ORG, bootstrap } from './test/harness';

const PREFIX = `/api/v1/organizations/${ORG.slug}`;

type Who = { userId: string; role?: string; caps?: string[] };

describe('Habitu: autorización por usuario, ACL del host y aislamiento entre organizaciones (PostgreSQL real)', () => {
  let h: Harness;
  const ana: Who = { userId: 'u-ana' };
  const bob: Who = { userId: 'u-bob' };
  const eve: Who = { userId: 'u-eve' };
  const admin: Who = { userId: 'u-admin', role: 'admin' };
  const viewer: Who = { userId: 'u-viewer', caps: ['growth.view'] };

  const call = (who: Who, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
    h.app.inject({ method, url: `${PREFIX}${url}`, headers: h.auth(who), payload: payload as object });

  const create = async (who: Who, url: string, payload: unknown) => {
    const res = await call(who, 'POST', url, payload);
    assert.equal(res.statusCode, 201, res.body);
    return res.json().data as { Id: string };
  };
  const clearAccess = async () => (await import('./shared/services.js')).services().kit.access.clear();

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
    await clearAccess();
    await h.prisma.$executeRawUnsafe(
      'TRUNCATE weekly_actions, xp_events, area_rank_events, wins, journal_entries, habit_checkins, habits, goal_key_results, goals, area_projects, area_snapshots, areas, project_refs, processed_events CASCADE',
    );
  });

  test('H-01 diario: otro miembro no lo lee, edita ni borra (404) y el dueño sí', async () => {
    const entry = await create(ana, '/journal', { content: 'SECRETO DE ANA' });
    assert.equal((await call(bob, 'GET', '/journal')).json().data.total, 0);
    assert.equal((await call(bob, 'PATCH', `/journal/${entry.Id}`, { content: 'x' })).statusCode, 404);
    assert.equal((await call(bob, 'DELETE', `/journal/${entry.Id}`)).statusCode, 404);
    assert.equal((await call(admin, 'DELETE', `/journal/${entry.Id}`)).statusCode, 404, 'ni siquiera un administrador accede al diario ajeno');
    const own = (await call(ana, 'GET', '/journal')).json().data;
    assert.deepEqual(own.entries.map((e: { Content: string }) => e.Content), ['SECRETO DE ANA']);
  });

  test('H-01 hábitos: otro miembro no los lista, no hace check-in ni los edita; el dueño sí', async () => {
    const area = await create(ana, '/areas', { name: 'Salud' });
    const habit = await create(ana, '/habits', { areaId: area.Id, title: 'Correr' });
    assert.deepEqual((await call(bob, 'GET', '/habits')).json().data, []);
    assert.equal((await call(bob, 'POST', `/habits/${habit.Id}/checkins`, { date: '2026-11-01' })).statusCode, 404);
    assert.equal((await call(bob, 'PATCH', `/habits/${habit.Id}`, { title: 'x' })).statusCode, 404);
    assert.equal((await call(bob, 'DELETE', `/habits/${habit.Id}`)).statusCode, 404);
    assert.equal(await h.prisma.habitCheckin.count(), 0);
    assert.equal((await call(ana, 'POST', `/habits/${habit.Id}/checkins`, { date: '2026-11-01' })).statusCode, 200);
  });

  test('H-01 export: solo entrega lo propio (ni un viewer ni un administrador reciben el diario o los hábitos de otro)', async () => {
    const area = await create(ana, '/areas', { name: 'Salud' });
    await create(ana, '/habits', { areaId: area.Id, title: 'Correr' });
    await create(ana, '/journal', { content: 'SECRETO DE ANA' });
    for (const who of [viewer, bob, admin]) {
      const data = (await call(who, 'GET', '/growth/export')).json().data;
      assert.equal(data.journalEntries.length, 0, who.userId);
      assert.equal(data.habits.length, 0, who.userId);
    }
    const mine = (await call(ana, 'GET', '/growth/export')).json().data;
    assert.deepEqual([mine.journalEntries.length, mine.habits.length], [1, 1]);
  });

  test('H-01 migración: filas heredadas pasan al creador del área; sin área quedan sin dueño y solo las ve el export de administradores', async () => {
    const area = await create(ana, '/areas', { name: 'Salud' });
    const legacyWithArea = randomUUID();
    const orphan = randomUUID();
    await h.prisma.$executeRawUnsafe(
      `INSERT INTO journal_entries (id, org_id, area_id, content, updated_at) VALUES ('${legacyWithArea}', '${ORG.id}', '${area.Id}', 'antiguo', now()), ('${orphan}', '${ORG.id}', NULL, 'huérfano', now())`,
    );
    const sql = readFileSync(path.join(__dirname, '../prisma/migrations/20261102000000_personal_ownership/migration.sql'), 'utf8');
    for (const statement of sql.replace(/^--.*$/gm, '').split(';').map((s) => s.trim()).filter(Boolean)) await h.prisma.$executeRawUnsafe(statement);
    const rows = await h.prisma.journalEntry.findMany({ where: { Id: { in: [legacyWithArea, orphan] } } });
    assert.deepEqual(Object.fromEntries(rows.map((r) => [r.Id, r.UserId])), { [legacyWithArea]: ana.userId, [orphan]: null });
    assert.equal((await call(bob, 'GET', '/growth/export')).json().data.journalEntries.length, 0);
    assert.deepEqual((await call(admin, 'GET', '/growth/export')).json().data.journalEntries.map((e: { Content: string }) => e.Content), ['huérfano']);
  });

  test('H-02 proyecto: sin acceso al proyecto no se listan sus objetivos ni se ven por id ni en el área', async () => {
    const projectId = randomUUID();
    await h.seedProject(projectId);
    const area = await create(admin, '/areas', { name: 'Trabajo' });
    h.host.state.rules.set(`${eve.userId}|area:${area.Id}`, 'edit');
    const goal = await create(admin, '/goals', { title: 'Lanzar', type: 'anual', areaId: area.Id, projectId });
    await call(admin, 'POST', `/areas/${area.Id}/projects`, { projectId });

    assert.equal((await call(eve, 'GET', `/goals?projectId=${projectId}`)).json().data.goals.length, 0);
    assert.equal((await call(eve, 'GET', `/goals/${goal.Id}`)).statusCode, 404);
    assert.deepEqual((await call(eve, 'GET', `/areas/${area.Id}`)).json().data.Projects, []);
    assert.equal((await call(eve, 'GET', `/metrics/summary?projectId=${projectId}`)).statusCode, 404);
    assert.equal((await call(eve, 'GET', '/search?q=Lanzar')).json().hits.length, 0);

    h.host.state.projectAccess.set(`${eve.userId}|${projectId}`, 'view');
    await clearAccess();
    assert.equal((await call(eve, 'GET', `/goals/${goal.Id}`)).statusCode, 200);
    assert.equal((await call(eve, 'GET', '/search?q=Lanzar')).json().hits.length, 1);
  });

  test('H-02 área/objetivo con regla none en el host: ocultos en listados, detalle, xp, snapshots y export; administradores los ven', async () => {
    const area = await create(admin, '/areas', { name: 'Finanzas' });
    const goal = await create(admin, '/goals', { title: 'Ahorrar', type: 'anual', areaId: area.Id });
    h.host.state.rules.set(`${eve.userId}|area:${area.Id}`, 'none');
    await clearAccess();

    assert.deepEqual((await call(eve, 'GET', '/areas')).json().data, []);
    for (const url of [`/areas/${area.Id}`, `/areas/${area.Id}/xp`, `/areas/${area.Id}/rank-history`, `/areas/${area.Id}/snapshots`, `/goals/${goal.Id}`]) {
      assert.equal((await call(eve, 'GET', url)).statusCode, 404, url);
    }
    assert.equal((await call(eve, 'GET', '/growth/export')).json().data.areas.length, 0);
    assert.equal((await call(admin, 'GET', `/areas/${area.Id}`)).statusCode, 200);

    h.host.state.rules.delete(`${eve.userId}|area:${area.Id}`);
    h.host.state.rules.set(`${eve.userId}|goal:${goal.Id}`, 'none');
    await clearAccess();
    assert.equal((await call(eve, 'GET', '/goals')).json().data.goals.length, 0);
    assert.equal((await call(eve, 'GET', `/areas/${area.Id}`)).statusCode, 200);
  });

  test('H-02 falla cerrado: si el host de permisos cae, un miembro recibe 503 y no datos', async () => {
    const area = await create(admin, '/areas', { name: 'Finanzas' });
    await create(admin, '/goals', { title: 'Ahorrar', type: 'anual', areaId: area.Id });
    h.host.state.down = true;
    try {
      assert.equal((await call(eve, 'GET', '/goals')).statusCode, 503);
    } finally {
      h.host.state.down = false;
    }
  });

  test('H-03 un miembro no edita ni borra áreas, objetivos ni resultados clave ajenos; creador, administrador y regla explícita sí', async () => {
    const area = await create(ana, '/areas', { name: 'Salud' });
    const goal = await create(ana, '/goals', { title: 'Correr', type: 'anual', areaId: area.Id });
    const kr = await create(ana, `/goals/${goal.Id}/key-results`, { title: 'km' });

    const denied: [Parameters<typeof call>[1], string, unknown?][] = [
      ['PUT', `/areas/${area.Id}`, { name: 'x' }],
      ['DELETE', `/areas/${area.Id}`],
      ['PATCH', `/goals/${goal.Id}`, { title: 'x' }],
      ['DELETE', `/goals/${goal.Id}`],
      ['POST', `/goals/${goal.Id}/key-results`, { title: 'y' }],
      ['PATCH', `/goals/${goal.Id}/key-results/${kr.Id}`, { isDone: true }],
      ['DELETE', `/goals/${goal.Id}/key-results/${kr.Id}`],
      ['POST', '/goals', { title: 'En área ajena', type: 'anual', areaId: area.Id }],
    ];
    for (const [method, url, body] of denied) {
      const res = await call(bob, method, url, body);
      assert.equal(res.statusCode, 403, `${method} ${url}`);
      assert.equal(res.json().error.code, 'OWNERSHIP_REQUIRED');
    }
    assert.equal(await h.prisma.goal.count({ where: { DeletedAt: null } }), 1);

    assert.equal((await call(ana, 'PATCH', `/goals/${goal.Id}`, { title: 'propio' })).statusCode, 200);
    assert.equal((await call(admin, 'PATCH', `/goals/${goal.Id}`, { title: 'admin' })).statusCode, 200);
    h.host.state.rules.set(`${bob.userId}|area:${area.Id}`, 'edit');
    await clearAccess();
    assert.equal((await call(bob, 'PATCH', `/goals/${goal.Id}`, { title: 'concedido' })).statusCode, 200);
    assert.equal((await call(bob, 'DELETE', `/areas/${area.Id}`)).statusCode, 200);
  });

  test('H-04 PUT /wins con areaId de otra organización → 404 y no se enlaza', async () => {
    const win = await create(ana, '/wins', { cardTitle: 'Hecho' });
    const foreign = await h.prisma.area.create({ data: { OrgId: OTHER_ORG.id, Name: 'AREA AJENA SECRETA' } });
    const res = await call(ana, 'PUT', `/wins/${win.Id}`, { areaId: foreign.Id });
    assert.equal(res.statusCode, 404, res.body);
    assert.equal((await h.prisma.win.findUniqueOrThrow({ where: { Id: win.Id } })).AreaId, null);
  });

  test('H-05 POST /wins con goalId de otra organización → 404; borrar un win no toca objetivos ajenos', async () => {
    const foreignArea = await h.prisma.area.create({ data: { OrgId: OTHER_ORG.id, Name: 'Ajena' } });
    const foreignGoal = await h.prisma.goal.create({ data: { OrgId: OTHER_ORG.id, AreaId: foreignArea.Id, Title: 'Ajeno', Type: 'anual', ArchivedCards: 7 } });
    assert.equal((await call(ana, 'POST', '/wins', { cardTitle: 'x', goalId: foreignGoal.Id })).statusCode, 404);

    const win = await h.prisma.win.create({ data: { OrgId: ORG.id, UserId: ana.userId, CardTitle: 'forzado', GoalId: foreignGoal.Id } });
    assert.equal((await call(ana, 'DELETE', `/wins/${win.Id}`)).statusCode, 200);
    assert.equal((await h.prisma.goal.findUniqueOrThrow({ where: { Id: foreignGoal.Id } })).ArchivedCards, 7);
  });

  test('H-01 logros: los manuales de otro usuario no se listan ni se modifican; los automáticos (sin dueño) son visibles', async () => {
    const win = await create(ana, '/wins', { cardTitle: 'Privado' });
    await h.prisma.win.create({ data: { OrgId: ORG.id, CardTitle: 'Automático' } });
    const titles = (await call(bob, 'GET', '/wins')).json().data.wins.map((w: { CardTitle: string }) => w.CardTitle);
    assert.deepEqual(titles, ['Automático']);
    assert.equal((await call(bob, 'PUT', `/wins/${win.Id}`, { reflectionNote: 'x' })).statusCode, 404);
    assert.equal((await call(bob, 'DELETE', `/wins/${win.Id}`)).statusCode, 404);
  });

  test('H-06 el nombre del proyecto de una tarjeta de un proyecto sin acceso no se filtra en acciones semanales', async () => {
    const cardId = randomUUID();
    const projectId = randomUUID();
    h.kanban.state.cards.set(cardId, { id: cardId, title: 'T', projectId, projectName: 'PROYECTO CONFIDENCIAL', isArchived: false, isCompleted: false, columnIndex: 0, columnCount: 3 });
    const area = await create(eve, '/areas', { name: 'Mía' });
    await create(eve, '/weekly-actions', { areaId: area.Id, title: 'Espiar', parentCardId: cardId, weekNumber: 10, year: 2026 });

    const list = async (who: Who) => (await call(who, 'GET', '/weekly-actions?weekNumber=10&year=2026')).json().data as { ProjectName: string | null }[];
    assert.equal((await list(eve))[0].ProjectName, null);
    assert.equal((await list(admin))[0].ProjectName, 'PROYECTO CONFIDENCIAL');

    h.host.state.projectAccess.set(`${eve.userId}|${projectId}`, 'view');
    await clearAccess();
    assert.equal((await list(eve))[0].ProjectName, 'PROYECTO CONFIDENCIAL');
  });

  test('H-06 el progreso de subtareas de tarjetas de proyectos sin acceso no se calcula para el solicitante', async () => {
    const cardId = randomUUID();
    h.kanban.state.cards.set(cardId, { id: cardId, title: 'T', projectId: randomUUID(), projectName: 'P', isArchived: false, isCompleted: false, columnIndex: 2, columnCount: 3 });
    const area = await create(eve, '/areas', { name: 'Mía' });
    const goal = await create(eve, '/goals', { title: 'G', type: 'anual', areaId: area.Id });
    const res = await call(eve, 'PATCH', `/goals/${goal.Id}`, { subtasks: [{ id: 's1', title: 'S', isCompleted: false, cardId }] });
    assert.equal(res.json().data.Subtasks[0].progressPercent, 0);
  });

  test('H-07 validación: fechas inválidas → 400 (no 500), textos y arrays con tope, proyecto de otra organización en acciones semanales → 404', async () => {
    const area = await create(ana, '/areas', { name: 'Salud' });
    assert.equal((await call(ana, 'POST', '/goals', { title: 'a', type: 'anual', areaId: area.Id, startDate: 'abc' })).statusCode, 400);
    assert.equal((await call(ana, 'POST', '/goals', { title: 'a'.repeat(800_000), type: 'anual', areaId: area.Id })).statusCode, 400);
    const goal = await create(ana, '/goals', { title: 'ok', type: 'anual', areaId: area.Id, startDate: '2026-01-01' });
    const many = Array.from({ length: 201 }, (_, i) => ({ id: `s${i}`, title: 't', isCompleted: false }));
    assert.equal((await call(ana, 'PATCH', `/goals/${goal.Id}`, { subtasks: many })).statusCode, 400);

    const foreignProject = randomUUID();
    await h.seedProject(foreignProject, OTHER_ORG.id);
    const res = await call(ana, 'POST', '/weekly-actions', { areaId: area.Id, title: 'x', weekNumber: 10, year: 2026, projectId: foreignProject });
    assert.equal(res.statusCode, 404, res.body);
  });
});
