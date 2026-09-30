import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { injectCan } from '../../core/capabilities';
import { guarded } from '../../core/guarded';
import { Area, HabituApi, JournalEntry } from '../../core/habitu-api';

/** Diario de crecimiento: notas fechadas, opcionalmente ligadas a un área (cobran XP la primera vez del día). */
@Component({
  selector: 'fh-journal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Diario</h1>
    @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }

    @if (can('journal.write')) {
      <form class="card stack" (submit)="add($event, content, area)">
        <label class="field">¿Qué has aprendido o sentido hoy?<textarea #content rows="3" maxlength="5000" required></textarea></label>
        <div class="row">
          <select #area aria-label="Área"><option value="">Sin área</option>@for (a of areas(); track a.Id) { <option [value]="a.Id">{{ a.Name }}</option> }</select>
          <button class="btn primary" type="submit">Guardar entrada</button>
        </div>
      </form>
    }

    <ul class="entries">
      @for (entry of entries(); track entry.Id) {
        <li class="card">
          <div class="row"><strong>{{ when(entry) }}</strong>@if (areaName(entry); as name) { <span class="tag">{{ name }}</span> }
            <span class="spacer"></span>@if (can('journal.write')) { <button class="btn small danger" type="button" (click)="remove(entry)" aria-label="Eliminar entrada">✕</button> }</div>
          <p>{{ entry.Content }}</p>
        </li>
      } @empty {
        @if (loaded()) { <li class="muted">Todavía no hay entradas.</li> }
      }
    </ul>
  `,
  styles: `.entries { list-style: none; padding: 0; margin: 16px 0 0; display: flex; flex-direction: column; gap: 12px; } p { white-space: pre-wrap; margin: 6px 0 0; } .spacer { flex: 1; }`,
})
export class JournalComponent implements OnInit {
  private readonly api = inject(HabituApi);
  protected readonly can = injectCan();
  protected readonly entries = signal<JournalEntry[]>([]);
  protected readonly areas = signal<Area[]>([]);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly run = guarded(this.error);

  protected when = (entry: JournalEntry) => new Date(entry.CreatedAt).toLocaleString();
  protected areaName = (entry: JournalEntry) => this.areas().find((a) => a.Id === entry.AreaId)?.Name ?? null;

  async ngOnInit(): Promise<void> {
    await this.run(async () => {
      const [journal, areas] = await Promise.all([this.api.listJournal(), this.api.listAreas()]);
      this.entries.set(journal.entries);
      this.areas.set(areas);
    }, 'No se pudo cargar el diario');
    this.loaded.set(true);
  }

  protected async add(event: Event, content: HTMLTextAreaElement, area: HTMLSelectElement): Promise<void> {
    event.preventDefault();
    const text = content.value.trim();
    if (!text) return;
    await this.run(async () => {
      const entry = await this.api.createJournal({ content: text, areaId: area.value || null });
      this.entries.set([entry, ...this.entries()]);
      content.value = '';
    });
  }

  protected async remove(entry: JournalEntry): Promise<void> {
    await this.run(async () => {
      await this.api.deleteJournal(entry.Id);
      this.entries.set(this.entries().filter((e) => e.Id !== entry.Id));
    });
  }
}
