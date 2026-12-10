import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Area, AreaXp, HabituApi } from '../../core/habitu-api';
import { DataCache } from '../../core/cache/data-cache';
import { guarded } from '../../core/guarded';
import { injectCan } from '../../core/capabilities';

interface AreaCard {
  area: Area;
  xp: AreaXp | null;
}

/** Áreas de vida con su rango y XP; desde aquí se crean y se abre el detalle. */
@Component({
  selector: 'fh-areas',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Áreas de vida</h1>
    @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }

    @if (can('area.manage')) {
      <form class="row" (submit)="create($event, name, color)">
        <input #name placeholder="Nueva área (p. ej. Salud)" aria-label="Nombre del área" required maxlength="100" />
        <input #color type="color" value="#6c5ce7" aria-label="Color" class="color" />
        <button class="btn primary" type="submit">Crear área</button>
      </form>
    }

    <div class="grid">
      @for (item of areas(); track item.area.Id) {
        <a class="card area" [routerLink]="['areas', item.area.Id]" [style.border-left-color]="item.area.Color">
          <h3>{{ item.area.Icon }} {{ item.area.Name }}</h3>
          @if (item.area.Purpose) { <p class="muted">{{ item.area.Purpose }}</p> }
          @if (item.xp; as xp) {
            <p><span class="tag">{{ xp.rankName }}</span> <span class="muted">{{ xp.totalXp }} XP</span>@if (xp.isDormant) { <span class="tag bad">Inactiva</span> }</p>
            @if (xp.nextRankAt !== null && xp.nextRankName) {
              <progress [max]="xp.nextRankAt" [value]="xp.xpInCycle" [attr.aria-label]="'Progreso hacia ' + xp.nextRankName"></progress>
              <span class="muted">Siguiente: {{ xp.nextRankName }} ({{ xp.nextRankAt }} XP)</span>
            }
          }
          <p class="muted">{{ item.area.Projects.length }} {{ item.area.Projects.length === 1 ? 'proyecto' : 'proyectos' }}</p>
        </a>
      } @empty {
        @if (loaded()) { <p class="muted">Aún no tienes áreas de vida. Crea la primera para empezar.</p> }
      }
    </div>
  `,
  styles: `
    .color { width: 44px; padding: 0; } .row { margin-bottom: 16px; }
    .area { border-left: 6px solid; display: block; color: inherit; } .area:hover { text-decoration: none; background: var(--surface-2); }
    progress { width: 100%; }
  `,
})
export class AreasComponent implements OnInit {
  private readonly api = inject(HabituApi);
  private readonly cache = inject(DataCache);
  protected readonly can = injectCan();
  protected readonly areas = signal<AreaCard[]>([]);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly run = guarded(this.error);

  ngOnInit(): Promise<void> {
    return this.load();
  }

  private async load(): Promise<void> {
    await this.run(
      () =>
        this.cache.swr(
          'areas',
          async () => {
            const areas = await this.api.listAreas();
            return Promise.all(areas.map(async (area) => ({ area, xp: await this.api.areaXp(area.Id).catch(() => null) })));
          },
          (cards) => {
            this.areas.set(cards);
            this.loaded.set(true);
          },
        ),
      'No se pudieron cargar las áreas',
    );
    this.loaded.set(true);
  }

  protected async create(event: Event, name: HTMLInputElement, color: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (!name.value.trim()) return;
    if (await this.run(async () => void (await this.api.createArea({ name: name.value.trim(), color: color.value.toUpperCase() })))) {
      name.value = '';
      this.cache.invalidate('areas');
      await this.load();
    }
  }
}
