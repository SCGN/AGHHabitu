import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { injectCan } from '../../core/capabilities';
import { guarded } from '../../core/guarded';
import { HabituApi, Leaderboard } from '../../core/habitu-api';
import { AvatarComponent } from '../../core/ui/avatar.component';

/** Ranking de la organización por XP y activación del sistema de XP y rangos (los valores de XP no son editables). */
@Component({
  selector: 'fh-ranking',
  imports: [AvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row">
      <h1>Ranking</h1>
      <label class="row"><input type="checkbox" [checked]="enabled()" [disabled]="!can('xp.configure')" (change)="setEnabled($any($event.target).checked)" /> Sistema de XP y rangos activado</label>
    </div>
    @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }

    @if (!enabled()) {
      <p class="muted">El sistema de XP está desactivado: no se acumulan puntos ni rangos.</p>
    } @else {
      <ol class="board">
        @for (entry of board()?.entries ?? []; track entry.userId; let i = $index) {
          <li class="card row"><strong class="pos">{{ i + 1 }}</strong><gh-avatar [src]="entry.avatarUrl" [name]="entry.userName" /><span class="grow">{{ entry.userName }}</span><span>{{ entry.totalXp }} XP</span></li>
        } @empty {
          <li class="muted">Todavía no hay puntuaciones.</li>
        }
      </ol>
    }
  `,
  styles: `.board { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 8px; max-width: 560px; } .pos { width: 2ch; } .grow { flex: 1; }`,
})
export class RankingComponent implements OnInit {
  private readonly api = inject(HabituApi);
  protected readonly can = injectCan();
  protected readonly board = signal<Leaderboard | null>(null);
  protected readonly enabled = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly run = guarded(this.error);

  ngOnInit(): Promise<void> {
    return this.load();
  }

  private async load(): Promise<void> {
    await this.run(async () => {
      const board = await this.api.leaderboard();
      this.board.set(board);
      this.enabled.set(board.enabled);
    }, 'No se pudo cargar el ranking');
  }

  protected async setEnabled(value: boolean): Promise<void> {
    await this.run(async () => void (await this.api.setXpEnabled(value)));
    await this.load();
  }
}
