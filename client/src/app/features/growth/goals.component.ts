import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { injectCan } from '../../core/capabilities';
import { guarded } from '../../core/guarded';
import { Area, Goal, GoalInput, GoalType, HabituApi, Priority, ProjectRef } from '../../core/habitu-api';

const TYPE_LABEL: Record<GoalType, string> = { anual: 'Anual', trimestral_90d: '90 días', semanal: 'Semanal' };
const PRIORITY_LABEL: Record<Priority, string> = { low: 'Baja', medium: 'Media', high: 'Alta', urgent: 'Urgente' };

/** Objetivos con progreso manual o automático (por tarjetas archivadas en Kanban), resultados clave y XP. */
@Component({
  selector: 'fh-goals',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row">
      <h1>Objetivos</h1>
      <select aria-label="Filtrar por área" (change)="filterArea.set($any($event.target).value); reload()">
        <option value="">Todas las áreas</option>
        @for (a of areas(); track a.Id) { <option [value]="a.Id">{{ a.Name }}</option> }
      </select>
      <select aria-label="Filtrar por estado" (change)="filterStatus.set($any($event.target).value); reload()">
        <option value="">Todos</option><option value="activo">Activos</option><option value="completado">Completados</option><option value="archivado">Archivados</option>
      </select>
    </div>
    @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }

    @if (can('goal.manage')) {
    <details class="card" [open]="!goals().length && loaded()">
      <summary>Nuevo objetivo</summary>
      <form class="stack" (submit)="create($event, f)" #f>
        <label class="field">Título<input name="title" required /></label>
        <div class="row">
          <label class="field">Área
            <select name="areaId" required>@for (a of areas(); track a.Id) { <option [value]="a.Id">{{ a.Name }}</option> }</select>
          </label>
          <label class="field">Tipo
            <select name="type">@for (t of types; track t.value) { <option [value]="t.value">{{ t.label }}</option> }</select>
          </label>
          <label class="field">Prioridad
            <select name="priority">@for (p of priorities; track p.value) { <option [value]="p.value" [selected]="p.value === 'medium'">{{ p.label }}</option> }</select>
          </label>
          <label class="field">Proyecto
            <select name="projectId"><option value="">Sin proyecto</option>@for (p of projects(); track p.Id) { <option [value]="p.Id">{{ p.Name }}</option> }</select>
          </label>
        </div>
        <div class="row">
          <label class="field">Progreso
            <select name="progressMode"><option value="manual">Manual</option><option value="automatic">Automático (tarjetas archivadas)</option></select>
          </label>
          <label class="field">Meta de puntos (modo automático)<input name="pointsTarget" type="number" min="1" /></label>
          <label class="field">Fecha límite<input name="endDate" type="date" /></label>
        </div>
        <button class="btn primary" type="submit" [disabled]="!areas().length">Crear objetivo</button>
        @if (!areas().length) { <span class="muted">Crea antes un área de vida.</span> }
      </form>
    </details>
    }

    <fieldset class="bare stack list" [disabled]="!can('goal.manage')">
      @for (goal of goals(); track goal.Id) {
        <article class="card goal" [style.border-left-color]="goal.Color ?? goal.Area?.Color ?? 'var(--border)'">
          <header class="row">
            <h3>{{ goal.Title }}</h3>
            <span class="tag">{{ typeLabel(goal.Type) }}</span>
            <span class="tag">{{ priorityLabel(goal.Priority) }}</span>
            @if (goal.Area) { <span class="tag">{{ goal.Area.Name }}</span> }
            <span class="tag" [class.ok]="goal.Status === 'completado'">{{ goal.Status }}</span>
            <span class="muted">{{ goal.XpEarned }}/{{ goal.XpTotal }} XP</span>
          </header>

          <progress [max]="100" [value]="shown(goal)" [attr.aria-label]="'Progreso de ' + goal.Title"></progress>
          @if (goal.ProgressMode === 'automatic') {
            <span class="muted">{{ goal.PointsEarned }} / {{ goal.PointsTarget }} puntos · {{ shown(goal) }}% (tarjetas archivadas en Kanban)</span>
          } @else {
            <label class="row muted">Progreso {{ goal.Progress }}%
              <input type="range" min="0" max="100" step="5" [value]="goal.Progress" (change)="patch(goal, { progress: +$any($event.target).value })" [attr.aria-label]="'Progreso manual de ' + goal.Title" />
            </label>
          }

          <ul class="plain">
            @for (kr of goal.KeyResults; track kr.Id) {
              <li class="row">
                <input type="checkbox" [checked]="kr.IsDone" (change)="keyResult(goal, kr.Id, { isDone: $any($event.target).checked })" [attr.aria-label]="kr.Title" />
                <span [class.done]="kr.IsDone">{{ kr.Title }}</span>
                <input class="num" type="number" [value]="kr.CurrentValue" (change)="keyResult(goal, kr.Id, { currentValue: +$any($event.target).value })" [attr.aria-label]="'Valor actual de ' + kr.Title" />
                <span class="muted">/ {{ kr.TargetValue }} {{ kr.Unit }}</span>
                <button class="btn small" type="button" (click)="removeKeyResult(goal, kr.Id)" [attr.aria-label]="'Quitar ' + kr.Title">✕</button>
              </li>
            }
          </ul>
          <form class="row" (submit)="addKeyResult($event, goal, kr)">
            <input #kr placeholder="Nuevo resultado clave" aria-label="Nuevo resultado clave" />
            <button class="btn small" type="submit">Añadir</button>
          </form>

          <footer class="row">
            @if (goal.Status !== 'completado') { <button class="btn small" type="button" (click)="patch(goal, { status: 'completado' })">Completar</button> }
            @else { <button class="btn small" type="button" (click)="patch(goal, { status: 'activo' })">Reabrir</button> }
            @if (goal.Status !== 'archivado') { <button class="btn small" type="button" (click)="patch(goal, { status: 'archivado' })">Archivar</button> }
            <button class="btn small danger" type="button" (click)="remove(goal)">Eliminar</button>
          </footer>
        </article>
      } @empty {
        @if (loaded()) { <p class="muted">No hay objetivos con estos filtros.</p> }
      }
    </fieldset>
  `,
  styles: `
    .goal { border-left: 6px solid; } .goal h3 { margin: 0; flex: 1; } progress { width: 100%; } .plain { list-style: none; margin: 8px 0; padding: 0; }
    .num { width: 90px; } .done { text-decoration: line-through; color: var(--muted); } .list { margin-top: 16px; } summary { cursor: pointer; font-weight: 600; }
  `,
})
export class GoalsComponent implements OnInit {
  private readonly api = inject(HabituApi);
  protected readonly can = injectCan();
  protected readonly goals = signal<Goal[]>([]);
  protected readonly areas = signal<Area[]>([]);
  protected readonly projects = signal<ProjectRef[]>([]);
  protected readonly filterArea = signal('');
  protected readonly filterStatus = signal('');
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly run = guarded(this.error);

  protected readonly types = (Object.keys(TYPE_LABEL) as GoalType[]).map((value) => ({ value, label: TYPE_LABEL[value] }));
  protected readonly priorities = (Object.keys(PRIORITY_LABEL) as Priority[]).map((value) => ({ value, label: PRIORITY_LABEL[value] }));
  protected typeLabel = (type: GoalType) => TYPE_LABEL[type];
  protected priorityLabel = (priority: Priority) => PRIORITY_LABEL[priority];

  /** En modo automático el % sale de los puntos ganados y la meta; en manual, del control deslizante. */
  protected shown(goal: Goal): number {
    if (goal.Status === 'completado') return 100;
    if (goal.ProgressMode === 'automatic') return goal.PointsTarget ? Math.min(100, Math.round((goal.PointsEarned / goal.PointsTarget) * 100)) : 0;
    return goal.Progress;
  }

  async ngOnInit(): Promise<void> {
    await this.run(async () => {
      const [areas, projects] = await Promise.all([this.api.listAreas(), this.api.listProjects().catch(() => [])]);
      this.areas.set(areas);
      this.projects.set(projects);
    });
    await this.reload();
  }

  protected async reload(): Promise<void> {
    await this.run(async () => {
      this.goals.set((await this.api.listGoals({ areaId: this.filterArea(), status: this.filterStatus() })).goals);
    }, 'No se pudieron cargar los objetivos');
    this.loaded.set(true);
  }

  protected async create(event: Event, form: HTMLFormElement): Promise<void> {
    event.preventDefault();
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? '').trim();
    const mode = text('progressMode') as 'manual' | 'automatic';
    const input: GoalInput = {
      title: text('title'),
      areaId: text('areaId'),
      type: text('type') as GoalType,
      priority: text('priority') as Priority,
      projectId: text('projectId') || null,
      progressMode: mode,
      pointsTarget: mode === 'automatic' && text('pointsTarget') ? Number(text('pointsTarget')) : null,
      endDate: text('endDate') ? new Date(`${text('endDate')}T12:00:00`).toISOString() : null,
    };
    if (!input.title) return;
    if (await this.run(async () => void (await this.api.createGoal(input)))) {
      form.reset();
      await this.reload();
    }
  }

  protected async patch(goal: Goal, patch: Parameters<HabituApi['updateGoal']>[1]): Promise<void> {
    if (await this.run(async () => void (await this.api.updateGoal(goal.Id, patch)))) await this.reload();
  }

  protected async keyResult(goal: Goal, krId: string, patch: Parameters<HabituApi['updateKeyResult']>[2]): Promise<void> {
    if (await this.run(async () => void (await this.api.updateKeyResult(goal.Id, krId, patch)))) await this.reload();
  }

  protected async addKeyResult(event: Event, goal: Goal, input: HTMLInputElement): Promise<void> {
    event.preventDefault();
    const title = input.value.trim();
    if (!title) return;
    if (await this.run(async () => void (await this.api.addKeyResult(goal.Id, { title })))) {
      input.value = '';
      await this.reload();
    }
  }

  protected async removeKeyResult(goal: Goal, krId: string): Promise<void> {
    if (await this.run(() => this.api.deleteKeyResult(goal.Id, krId).then(() => undefined))) await this.reload();
  }

  protected async remove(goal: Goal): Promise<void> {
    if (!window.confirm(`¿Eliminar el objetivo "${goal.Title}"?`)) return;
    if (await this.run(() => this.api.deleteGoal(goal.Id).then(() => undefined))) await this.reload();
  }
}
