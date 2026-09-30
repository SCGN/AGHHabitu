import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { injectCan } from '../../core/capabilities';
import { guarded } from '../../core/guarded';
import { HabituApi, Win } from '../../core/habitu-api';

/** Logros: tarjetas completadas en Kanban, objetivos cumplidos y rangos alcanzados, con una nota de reflexión. */
@Component({
  selector: 'fh-wins',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Logros <span class="muted">({{ total() }})</span></h1>
    @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }
    <ul class="wins">
      @for (win of wins(); track win.Id) {
        <li class="card">
          <fieldset class="bare stack" [disabled]="!can('win.create')">
          <div class="row">
            <strong>🏆 {{ win.CardTitle }}</strong>
            @if (win.Area) { <span class="tag" [style.border-color]="win.Area.Color">{{ win.Area.Name }}</span> }
            <span class="muted spacer">{{ date(win) }}</span>
            <button class="btn small danger" type="button" (click)="remove(win)" aria-label="Eliminar logro">✕</button>
          </div>
          <label class="field">Reflexión
            <textarea rows="2" [value]="win.ReflectionNote ?? ''" placeholder="¿Qué te ha aportado?" (change)="note(win, $any($event.target).value)"></textarea>
          </label>
          </fieldset>
        </li>
      } @empty {
        @if (loaded()) { <li class="muted">Aún no hay logros: completa tarjetas u objetivos para verlos aquí.</li> }
      }
    </ul>
  `,
  styles: `.wins { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 12px; } .spacer { flex: 1; text-align: right; } .tag { border: 1px solid transparent; }`,
})
export class WinsComponent implements OnInit {
  private readonly api = inject(HabituApi);
  protected readonly can = injectCan();
  protected readonly wins = signal<Win[]>([]);
  protected readonly total = signal(0);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly run = guarded(this.error);

  protected date = (win: Win) => new Date(win.CompletedAt).toLocaleDateString();

  async ngOnInit(): Promise<void> {
    await this.run(async () => {
      const result = await this.api.listWins();
      this.wins.set(result.wins);
      this.total.set(result.total);
    }, 'No se pudieron cargar los logros');
    this.loaded.set(true);
  }

  protected async note(win: Win, text: string): Promise<void> {
    await this.run(async () => void (await this.api.updateWin(win.Id, { reflectionNote: text.trim() || null })));
  }

  protected async remove(win: Win): Promise<void> {
    await this.run(async () => {
      await this.api.deleteWin(win.Id);
      this.wins.set(this.wins().filter((w) => w.Id !== win.Id));
      this.total.set(this.total() - 1);
    });
  }
}
