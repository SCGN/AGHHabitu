import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { injectCan } from '../../core/capabilities';
import { guarded } from '../../core/guarded';
import { Area, Habit, HabituApi } from '../../core/habitu-api';
import { weekDays } from '../../core/week';

const DAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

/** Hábitos con su marcador de la semana en curso (un clic marca o desmarca el día; cobra o revierte XP). */
@Component({
  selector: 'fh-habits',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Hábitos</h1>
    @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }

    @if (can('habit.manage')) {
      <form class="row add" (submit)="create($event, title, area, target)">
        <input #title placeholder="Nuevo hábito" aria-label="Nombre del hábito" required maxlength="150" />
        <select #area aria-label="Área">@for (a of areas(); track a.Id) { <option [value]="a.Id">{{ a.Name }}</option> }</select>
        <label class="muted">Veces por semana <input #target type="number" min="1" max="7" value="7" class="num" /></label>
        <button class="btn primary" type="submit" [disabled]="!areas().length">Añadir</button>
      </form>
    }

    <fieldset class="bare" [disabled]="!can('habit.manage')">
    <div class="table-wrap"><table>
      <thead><tr><th>Hábito</th>@for (label of labels; track $index) { <th class="c">{{ label }}</th> }<th class="c">Semana</th><th></th></tr></thead>
      <tbody>
        @for (habit of habits(); track habit.Id) {
          <tr>
            <td><span class="dot" [style.background]="habit.Color"></span>{{ habit.Title }} <span class="muted">· {{ habit.Area.Name }}</span></td>
            @for (day of days; track day) {
              <td class="c">
                <button type="button" class="check" [class.on]="checked(habit, day)" [style.background]="checked(habit, day) ? habit.Color : 'transparent'"
                        [attr.aria-pressed]="checked(habit, day)" [attr.aria-label]="habit.Title + ' ' + day" (click)="toggle(habit, day)"></button>
              </td>
            }
            <td class="c" [class.ok]="doneThisWeek(habit) >= habit.TargetPerWeek">{{ doneThisWeek(habit) }}/{{ habit.TargetPerWeek }}</td>
            <td><button class="btn small danger" type="button" (click)="remove(habit)" [attr.aria-label]="'Eliminar ' + habit.Title">✕</button></td>
          </tr>
        } @empty {
          <tr><td [attr.colspan]="10" class="muted">{{ loaded() ? 'Aún no tienes hábitos.' : 'Cargando…' }}</td></tr>
        }
      </tbody>
    </table></div>
    </fieldset>
  `,
  styles: `
    .add { margin-bottom: 16px; } .num { width: 64px; } .c { text-align: center; } .ok { color: var(--ok); font-weight: 700; }
    .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 8px; }
    .check { width: 26px; height: 26px; border-radius: 50%; border: 2px solid var(--border); cursor: pointer; padding: 0; }
    .check.on { border-color: transparent; }
    table { min-width: 34rem; }
    th:first-child, td:first-child { position: sticky; left: 0; z-index: 1; background: var(--bg); }
    @media (pointer: coarse) { .check { width: 36px; height: 36px; } }
  `,
})
export class HabitsComponent implements OnInit {
  private readonly api = inject(HabituApi);
  protected readonly can = injectCan();
  protected readonly habits = signal<Habit[]>([]);
  protected readonly areas = signal<Area[]>([]);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly run = guarded(this.error);

  protected readonly labels = DAY_LABELS;
  protected readonly days = weekDays();
  private readonly marks = computed(() => new Map(this.habits().map((h) => [h.Id, new Set(h.Checkins.map((c) => c.Date.slice(0, 10)))])));
  protected checked = (habit: Habit, day: string) => this.marks().get(habit.Id)?.has(day) ?? false;
  protected doneThisWeek = (habit: Habit) => this.days.filter((day) => this.checked(habit, day)).length;

  async ngOnInit(): Promise<void> {
    await this.run(async () => {
      const [habits, areas] = await Promise.all([this.api.listHabits(), this.api.listAreas()]);
      this.habits.set(habits);
      this.areas.set(areas);
    }, 'No se pudieron cargar los hábitos');
    this.loaded.set(true);
  }

  protected async create(event: Event, title: HTMLInputElement, area: HTMLSelectElement, target: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (!title.value.trim() || !area.value) return;
    const targetPerWeek = Math.min(7, Math.max(1, Number(target.value) || 7));
    const created = await this.run(async () => {
      const habit = await this.api.createHabit({ areaId: area.value, title: title.value.trim(), targetPerWeek, frequency: targetPerWeek === 7 ? 'daily' : 'weekly' });
      this.habits.set([...this.habits(), habit]);
    });
    if (created) title.value = '';
  }

  protected async toggle(habit: Habit, day: string): Promise<void> {
    await this.run(async () => {
      const updated = await this.api.toggleCheckin(habit.Id, day);
      this.habits.set(this.habits().map((h) => (h.Id === habit.Id ? updated : h)));
    }, 'No se pudo registrar el día');
  }

  protected async remove(habit: Habit): Promise<void> {
    if (!window.confirm(`¿Eliminar el hábito "${habit.Title}"?`)) return;
    await this.run(async () => {
      await this.api.deleteHabit(habit.Id);
      this.habits.set(this.habits().filter((h) => h.Id !== habit.Id));
    });
  }
}
