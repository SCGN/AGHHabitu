import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { injectCan } from '../../core/capabilities';
import { guarded } from '../../core/guarded';
import { Area, AreaXp, HabituApi, ProjectRef } from '../../core/habitu-api';

/** Detalle de un área: datos, rango y XP por proyecto, y los proyectos de GradualHQ asignados a ella. */
@Component({
  selector: 'fh-area-detail',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="../.." class="muted">← Áreas</a>
    @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }

    @if (area(); as a) {
      <div class="stack">
        <h1><span class="dot" [style.background]="a.Color"></span>{{ a.Name }}</h1>

        <fieldset class="bare stack" [disabled]="!can('area.manage')">
        <div class="card stack">
          <label class="field">Nombre<input [value]="a.Name" (change)="save({ name: $any($event.target).value })" /></label>
          <label class="field">Propósito<textarea rows="2" [value]="a.Purpose ?? ''" (change)="save({ purpose: $any($event.target).value || null })"></textarea></label>
          <div class="row">
            <label class="field">Color<input type="color" [value]="a.Color" (change)="save({ color: $any($event.target).value.toUpperCase() })" /></label>
            <label class="field">Peso (0,1–5)<input type="number" step="0.1" min="0.1" max="5" [value]="a.Weight" (change)="save({ weight: +$any($event.target).value })" /></label>
            <label class="field">Conjunto de rangos
              <select (change)="save({ rankPack: $any($event.target).value })">
                @for (pack of packs; track pack.value) { <option [value]="pack.value" [selected]="pack.value === a.RankPack">{{ pack.label }}</option> }
              </select>
            </label>
          </div>
        </div>
        </fieldset>

        @if (xp(); as x) {
          <div class="card">
            <h3>Rango: {{ x.rankName }} @if (x.prestigeCount) { <span class="tag">Prestigio ×{{ x.prestigeCount }}</span> }</h3>
            <p>{{ x.totalXp }} XP en total · {{ x.distinctProjects }} {{ x.distinctProjects === 1 ? 'proyecto' : 'proyectos' }} distintos</p>
            @if (x.nextRankAt !== null && x.nextRankName) { <p class="muted">Siguiente rango: {{ x.nextRankName }} a los {{ x.nextRankAt }} XP del ciclo ({{ x.xpInCycle }} actuales)</p> }
            @if (x.heldByDiversityName) { <p class="muted">Retenido: necesitas más proyectos distintos para alcanzar {{ x.heldByDiversityName }}.</p> }
            @if (x.isDormant) { <p class="error">Sin actividad reciente: el área está inactiva.</p> }
            @for (p of x.byProject; track $index) { <div class="row"><span>{{ p.projectName ?? 'Sin proyecto' }}</span><span class="muted">{{ p.xp }} XP</span></div> }
          </div>
        }

        <div class="card">
          <h3>Proyectos de GradualHQ</h3>
          <ul class="plain">
            @for (project of a.Projects; track project.Id) {
              <li class="row">{{ project.Name }} @if (can('area.manage')) { <button class="btn small" type="button" (click)="unassign(project)">Quitar</button> }</li>
            } @empty { <li class="muted">Ningún proyecto asignado.</li> }
          </ul>
          @if (available().length && can('area.manage')) {
            <div class="row">
              <select #pick aria-label="Proyecto a asignar">@for (project of available(); track project.Id) { <option [value]="project.Id">{{ project.Name }}</option> }</select>
              <button class="btn small" type="button" (click)="assign(pick.value)">Asignar</button>
            </div>
          }
        </div>

        @if (can('area.manage')) { <button class="btn danger" type="button" (click)="remove()">Eliminar área</button> }
      </div>
    }
  `,
  styles: `.dot { display: inline-block; width: 14px; height: 14px; border-radius: 50%; margin-right: 8px; } .plain { list-style: none; padding: 0; margin: 0 0 8px; }`,
})
export class AreaDetailComponent implements OnInit {
  private readonly api = inject(HabituApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly can = injectCan();

  private readonly areaId = this.route.snapshot.paramMap.get('areaId') ?? '';
  protected readonly area = signal<Area | null>(null);
  protected readonly xp = signal<AreaXp | null>(null);
  private readonly projects = signal<ProjectRef[]>([]);
  protected readonly error = signal<string | null>(null);
  private readonly run = guarded(this.error);
  protected readonly packs = [
    { value: 'expedition', label: 'Expedición' },
    { value: 'military', label: 'Militar' },
    { value: 'nautical', label: 'Náutico' },
    { value: 'corporate', label: 'Corporativo' },
  ];
  protected readonly available = computed(() => {
    const taken = new Set(this.area()?.Projects.map((p) => p.Id));
    return this.projects().filter((p) => !taken.has(p.Id));
  });

  ngOnInit(): Promise<void> {
    return this.load();
  }

  private async load(): Promise<void> {
    await this.run(async () => {
      const [area, xp, projects] = await Promise.all([this.api.getArea(this.areaId), this.api.areaXp(this.areaId).catch(() => null), this.api.listProjects()]);
      this.area.set(area);
      this.xp.set(xp);
      this.projects.set(projects);
    }, 'No se pudo cargar el área');
  }

  protected async save(patch: Parameters<HabituApi['updateArea']>[1]): Promise<void> {
    if (await this.run(async () => void (await this.api.updateArea(this.areaId, patch)))) await this.load();
  }

  protected async assign(projectId: string): Promise<void> {
    if (projectId && (await this.run(() => this.api.assignProject(this.areaId, projectId).then(() => undefined)))) await this.load();
  }

  protected async unassign(project: ProjectRef): Promise<void> {
    if (await this.run(() => this.api.unassignProject(this.areaId, project.Id).then(() => undefined))) await this.load();
  }

  protected async remove(): Promise<void> {
    if (!window.confirm('¿Eliminar esta área? Sus objetivos y hábitos dejarán de mostrarse.')) return;
    if (await this.run(() => this.api.deleteArea(this.areaId).then(() => undefined))) await this.router.navigate(['../..'], { relativeTo: this.route });
  }
}
