import { Type, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { ApiError, Area, Goal, Habit, HabituApi, WeeklyAction } from '../../core/habitu-api';
import { HABITU_SESSION } from '../../core/session';
import { isoWeekOf } from '../../core/week';
import { AreaDetailComponent } from './area-detail.component';
import { AreasComponent } from './areas.component';
import { GoalsComponent } from './goals.component';
import { HabitsComponent } from './habits.component';
import { WeekComponent } from './week.component';

const area = (Id: string, extra: Partial<Area> = {}): Area => ({ Id, Name: `Área ${Id}`, Color: '#6C5CE7', Icon: null, Purpose: null, Weight: 1, RankPack: 'expedition', Projects: [], ...extra });
const goal = (Id: string, extra: Partial<Goal> = {}): Goal => ({
  Id, Title: `Objetivo ${Id}`, Description: null, Type: 'anual', AreaId: 'a1', ProjectId: null, Progress: 20, ProgressMode: 'manual', PointsTarget: null, PointsEarned: 0, XpEarned: 5, XpTotal: 50,
  Priority: 'medium', Status: 'activo', Color: null, StartDate: null, EndDate: null, KeyResults: [], ...extra,
});

describe('Crecimiento (GradualHQ Habitu)', () => {
  const api: Record<string, ReturnType<typeof vi.fn>> = {};
  for (const name of [
    'listAreas', 'areaXp', 'createArea', 'getArea', 'updateArea', 'deleteArea', 'listProjects', 'assignProject', 'unassignProject', 'listGoals', 'createGoal', 'updateGoal', 'deleteGoal',
    'addKeyResult', 'updateKeyResult', 'deleteKeyResult', 'listHabits', 'createHabit', 'deleteHabit', 'toggleCheckin', 'listWeeklyActions', 'createWeeklyAction', 'updateWeeklyAction',
    'deleteWeeklyAction', 'archiveWeek',
  ]) api[name] = vi.fn();

  async function mount<T>(component: Type<T>, params: Record<string, string> = {}) {
    for (const fn of Object.values(api)) fn.mockReset();
    api['listAreas'].mockResolvedValue([area('a1')]);
    api['areaXp'].mockResolvedValue({ totalXp: 40, xpInCycle: 40, prestigeCount: 0, distinctProjects: 1, byProject: [], rankName: 'Explorador', nextRankName: 'Guía', nextRankAt: 130, heldByDiversityName: null, isDormant: false });
    api['listProjects'].mockResolvedValue([]);
    api['listGoals'].mockResolvedValue({ goals: [goal('g1')], total: 1 });
    api['listHabits'].mockResolvedValue([]);
    api['listWeeklyActions'].mockResolvedValue([]);
    for (const name of ['createArea', 'updateGoal', 'createGoal', 'updateKeyResult', 'addKeyResult', 'updateArea', 'assignProject', 'unassignProject', 'updateWeeklyAction', 'createWeeklyAction', 'archiveWeek', 'deleteWeeklyAction']) api[name].mockResolvedValue({});

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: HabituApi, useValue: api },
        { provide: HABITU_SESSION, useValue: { user: { id: 'u1' } } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: new Map(Object.entries(params)), queryParamMap: new Map() } } },
      ],
    });
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    await vi.waitFor(() => expect((fixture.componentInstance as { loaded?: () => boolean }).loaded?.() ?? true).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 5));
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance as any, root: fixture.nativeElement as HTMLElement };
  }

  describe('áreas', () => {
    it('lista las áreas con su rango y XP', async () => {
      const { root } = await mount(AreasComponent);
      expect(root.textContent).toContain('Área a1');
      expect(root.textContent).toContain('Explorador');
      expect(root.textContent).toContain('40 XP');
    });

    it('crear un área envía nombre y color y recarga', async () => {
      const { component } = await mount(AreasComponent);
      const name = document.createElement('input');
      name.value = ' Salud ';
      const color = document.createElement('input');
      color.value = '#ff0000';
      await component.create(new Event('submit'), name, color);
      expect(api['createArea']).toHaveBeenCalledWith({ name: 'Salud', color: '#FF0000' });
      expect(name.value).toBe('');
      expect(api['listAreas']).toHaveBeenCalledTimes(2);
    });

    it('el detalle ofrece asignar solo proyectos no asignados y permite quitarlos', async () => {
      const { component } = await mount(AreaDetailComponent, { areaId: 'a1' });
      api['getArea'].mockResolvedValue(area('a1', { Projects: [{ Id: 'p1', Name: 'Web', Slug: 'web', Color: null, Icon: null }] }));
      api['listProjects'].mockResolvedValue([{ Id: 'p1', Name: 'Web', Slug: 'web', Color: null, Icon: null }, { Id: 'p2', Name: 'App', Slug: 'app', Color: null, Icon: null }]);
      await component.ngOnInit();
      expect(component.available().map((p: { Id: string }) => p.Id)).toEqual(['p2']);
      await component.assign('p2');
      expect(api['assignProject']).toHaveBeenCalledWith('a1', 'p2');
      await component.unassign({ Id: 'p1' });
      expect(api['unassignProject']).toHaveBeenCalledWith('a1', 'p1');
    });
  });

  describe('objetivos', () => {
    it('muestra el progreso manual y, en modo automático, el calculado con los puntos de Kanban', async () => {
      api['listGoals'].mockResolvedValue({ goals: [], total: 0 });
      const { component } = await mount(GoalsComponent);
      expect(component.shown(goal('m', { Progress: 35 }))).toBe(35);
      expect(component.shown(goal('a', { ProgressMode: 'automatic', PointsTarget: 8, PointsEarned: 2 }))).toBe(25);
      expect(component.shown(goal('t', { ProgressMode: 'automatic', PointsTarget: 4, PointsEarned: 9 }))).toBe(100);
      expect(component.shown(goal('s', { ProgressMode: 'automatic', PointsTarget: null }))).toBe(0);
      expect(component.shown(goal('c', { Status: 'completado', Progress: 10 }))).toBe(100);
    });

    it('crear un objetivo automático convierte el formulario en la petición esperada', async () => {
      const { component } = await mount(GoalsComponent);
      const form = document.createElement('form');
      form.innerHTML = `<input name="title" value="Leer 12 libros"><input name="areaId" value="a1"><input name="type" value="anual"><input name="priority" value="high">
        <input name="projectId" value=""><input name="progressMode" value="automatic"><input name="pointsTarget" value="12"><input name="endDate" value="2026-12-31">`;
      await component.create(new Event('submit'), form);
      expect(api['createGoal']).toHaveBeenCalledWith({
        title: 'Leer 12 libros', areaId: 'a1', type: 'anual', priority: 'high', projectId: null, progressMode: 'automatic', pointsTarget: 12, endDate: new Date('2026-12-31T12:00:00').toISOString(),
      });
    });

    it('un objetivo manual no envía meta de puntos', async () => {
      const { component } = await mount(GoalsComponent);
      const form = document.createElement('form');
      form.innerHTML = `<input name="title" value="X"><input name="areaId" value="a1"><input name="type" value="semanal"><input name="priority" value="low"><input name="progressMode" value="manual"><input name="pointsTarget" value="9">`;
      await component.create(new Event('submit'), form);
      expect(api['createGoal'].mock.calls[0][0]).toMatchObject({ progressMode: 'manual', pointsTarget: null, endDate: null });
    });

    it('completar, mover el progreso y editar resultados clave llaman a la API y recargan', async () => {
      const { component } = await mount(GoalsComponent);
      const g = goal('g1');
      await component.patch(g, { status: 'completado' });
      await component.patch(g, { progress: 60 });
      await component.keyResult(g, 'kr1', { isDone: true });
      expect(api['updateGoal']).toHaveBeenNthCalledWith(1, 'g1', { status: 'completado' });
      expect(api['updateGoal']).toHaveBeenNthCalledWith(2, 'g1', { progress: 60 });
      expect(api['updateKeyResult']).toHaveBeenCalledWith('g1', 'kr1', { isDone: true });
      expect(api['listGoals'].mock.calls.length).toBeGreaterThanOrEqual(4);
    });

    it('un error del servidor se muestra y no se recarga', async () => {
      const { component, fixture } = await mount(GoalsComponent);
      api['updateGoal'].mockRejectedValueOnce(new ApiError('La meta de puntos es obligatoria en modo automático', 400));
      const calls = api['listGoals'].mock.calls.length;
      await component.patch(goal('g1'), { progress: 10 });
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('meta de puntos');
      expect(api['listGoals'].mock.calls.length).toBe(calls);
    });
  });

  describe('hábitos', () => {
    const habit = (Checkins: { Date: string }[]): Habit => ({ Id: 'h1', Title: 'Meditar', Color: '#00AA00', Icon: null, Frequency: 'daily', TargetPerWeek: 3, Area: { Id: 'a1', Name: 'Salud', Color: '#000', Icon: null }, Checkins });

    it('marca los días de la semana ya registrados y cuenta el objetivo semanal', async () => {
      const { component } = await mount(HabitsComponent);
      const [monday, tuesday] = component.days as string[];
      component.habits.set([habit([{ Date: `${monday}T00:00:00.000Z` }, { Date: `${tuesday}T00:00:00.000Z` }, { Date: '2020-01-01T00:00:00.000Z' }])]);
      const h = component.habits()[0];
      expect(component.checked(h, monday)).toBe(true);
      expect(component.checked(h, component.days[2])).toBe(false);
      expect(component.doneThisWeek(h)).toBe(2);
    });

    it('pulsar un día registra el check-in y sustituye el hábito con la respuesta del servidor', async () => {
      const { component } = await mount(HabitsComponent);
      component.habits.set([habit([])]);
      const day = component.days[0] as string;
      api['toggleCheckin'].mockResolvedValue(habit([{ Date: `${day}T00:00:00.000Z` }]));
      await component.toggle(component.habits()[0], day);
      expect(api['toggleCheckin']).toHaveBeenCalledWith('h1', day);
      expect(component.doneThisWeek(component.habits()[0])).toBe(1);
    });
  });

  describe('semana', () => {
    const action = (Id: string, extra: Partial<WeeklyAction> = {}): WeeklyAction => ({
      Id, AreaId: 'a1', Title: `Acción ${Id}`, IsCompleted: false, WeekNumber: 1, Year: 2026, ProjectName: null, Subtasks: null, Area: { Id: 'a1', Name: 'Salud', Color: '#000', Icon: null }, ...extra,
    });

    it('carga las acciones de la semana ISO en curso y las agrupa por área', async () => {
      const { component, root, fixture } = await mount(WeekComponent);
      const now = isoWeekOf(new Date());
      expect(api['listWeeklyActions']).toHaveBeenCalledWith(now.weekNumber, now.year);
      api['listWeeklyActions'].mockResolvedValue([action('x')]);
      await component.go(0);
      fixture.detectChanges();
      expect(component.groups()[0].actions.map((a: WeeklyAction) => a.Id)).toEqual(['x']);
      expect(root.textContent).toContain('Acción x');
    });

    it('navegar cambia de semana, añadir y completar llaman a la API y archivar pide confirmación', async () => {
      const { component } = await mount(WeekComponent);
      const start = component.week();
      await component.go(1);
      expect(component.week().weekNumber).not.toBe(start.weekNumber);
      const input = document.createElement('input');
      input.value = ' Correr 5 km ';
      await component.add(new Event('submit'), area('a1'), input);
      expect(api['createWeeklyAction']).toHaveBeenCalledWith({ areaId: 'a1', title: 'Correr 5 km', ...component.week() });
      await component.toggle(action('x'));
      expect(api['updateWeeklyAction']).toHaveBeenCalledWith('x', { isCompleted: true });

      vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
      await component.archive();
      expect(api['archiveWeek']).not.toHaveBeenCalled();
      await component.archive();
      expect(api['archiveWeek']).toHaveBeenCalledWith(component.week().weekNumber, component.week().year);
    });
  });
});
