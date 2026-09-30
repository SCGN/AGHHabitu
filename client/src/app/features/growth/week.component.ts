import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { injectCan } from '../../core/capabilities';
import { guarded } from '../../core/guarded';
import { Area, HabituApi, WeeklyAction } from '../../core/habitu-api';
import { IsoWeek, isoWeekOf, shiftWeek } from '../../core/week';

/** Acciones de la semana por área. Las vinculadas a una tarjeta de Kanban se sincronizan con ella por contrato. */
@Component({
  selector: 'fh-week',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row">
      <button class="btn small" type="button" (click)="go(-1)" aria-label="Semana anterior">‹</button>
      <h1>Semana {{ week().weekNumber }} · {{ week().year }}</h1>
      <button class="btn small" type="button" (click)="go(1)" aria-label="Semana siguiente">›</button>
      <button class="btn small" type="button" (click)="today()">Esta semana</button>
      <span class="spacer"></span>
      <span class="muted">{{ done() }}/{{ actions().length }} hechas</span>
      @if (can('journal.write')) { <button class="btn small" type="button" (click)="archive()">Archivar semana</button> }
    </div>
    @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }

    @for (group of groups(); track group.area.Id) {
      <section class="card group" [style.border-left-color]="group.area.Color">
        <h3>{{ group.area.Icon }} {{ group.area.Name }}</h3>
        <fieldset class="bare" [disabled]="!can('journal.write')">
        <ul class="plain">
          @for (action of group.actions; track action.Id) {
            <li class="row">
              <input type="checkbox" [checked]="action.IsCompleted" (change)="toggle(action)" [attr.aria-label]="action.Title" />
              <span class="grow" [class.done]="action.IsCompleted">{{ action.Title }}</span>
              @if (action.ProjectName) { <span class="tag">{{ action.ProjectName }}</span> }
              @if (action.Subtasks?.length) { <span class="muted">☑ {{ subDone(action) }}/{{ action.Subtasks!.length }}</span> }
              <button class="btn small" type="button" (click)="remove(action)" [attr.aria-label]="'Eliminar ' + action.Title">✕</button>
            </li>
          }
        </ul>
        </fieldset>
        @if (can('journal.write')) {
          <form class="row" (submit)="add($event, group.area, input)">
            <input #input placeholder="Nueva acción" [attr.aria-label]="'Nueva acción en ' + group.area.Name" />
            <button class="btn small" type="submit">Añadir</button>
          </form>
        }
      </section>
    } @empty {
      @if (loaded()) { <p class="muted">Crea un área de vida para planificar tu semana.</p> }
    }
  `,
  styles: `.group { border-left: 6px solid; margin-bottom: 12px; } .plain { list-style: none; margin: 0 0 8px; padding: 0; } .grow { flex: 1; } .spacer { flex: 1; } .done { text-decoration: line-through; color: var(--muted); }`,
})
export class WeekComponent implements OnInit {
  private readonly api = inject(HabituApi);
  protected readonly can = injectCan();
  protected readonly week = signal<IsoWeek>(isoWeekOf(new Date()));
  protected readonly areas = signal<Area[]>([]);
  protected readonly actions = signal<WeeklyAction[]>([]);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly run = guarded(this.error);

  protected readonly done = computed(() => this.actions().filter((a) => a.IsCompleted).length);
  protected readonly groups = computed(() => this.areas().map((area) => ({ area, actions: this.actions().filter((a) => a.AreaId === area.Id) })));
  protected subDone = (action: WeeklyAction) => action.Subtasks?.filter((s) => s.isCompleted).length ?? 0;

  async ngOnInit(): Promise<void> {
    await this.run(async () => this.areas.set(await this.api.listAreas()), 'No se pudieron cargar las áreas');
    await this.load();
  }

  private async load(): Promise<void> {
    const { weekNumber, year } = this.week();
    await this.run(async () => this.actions.set(await this.api.listWeeklyActions(weekNumber, year)), 'No se pudieron cargar las acciones');
    this.loaded.set(true);
  }

  protected go(delta: number): Promise<void> {
    this.week.set(shiftWeek(this.week(), delta));
    return this.load();
  }

  protected today(): Promise<void> {
    this.week.set(isoWeekOf(new Date()));
    return this.load();
  }

  protected async add(event: Event, area: Area, input: HTMLInputElement): Promise<void> {
    event.preventDefault();
    const title = input.value.trim();
    if (!title) return;
    const { weekNumber, year } = this.week();
    if (await this.run(async () => void (await this.api.createWeeklyAction({ areaId: area.Id, title, weekNumber, year })))) {
      input.value = '';
      await this.load();
    }
  }

  protected async toggle(action: WeeklyAction): Promise<void> {
    await this.run(async () => void (await this.api.updateWeeklyAction(action.Id, { isCompleted: !action.IsCompleted })));
    await this.load();
  }

  protected async remove(action: WeeklyAction): Promise<void> {
    await this.run(() => this.api.deleteWeeklyAction(action.Id).then(() => undefined));
    await this.load();
  }

  protected async archive(): Promise<void> {
    const { weekNumber, year } = this.week();
    if (!window.confirm(`¿Archivar las acciones de la semana ${weekNumber}?`)) return;
    await this.run(async () => void (await this.api.archiveWeek(weekNumber, year)));
    await this.load();
  }
}
