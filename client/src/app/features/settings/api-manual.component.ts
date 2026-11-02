import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiManual, HabituApi } from '../../core/habitu-api';
import { guarded } from '../../core/guarded';
import { injectIsOwner } from '../../core/owner';

type Endpoint = ApiManual['endpoints'][number];

/** Manual de la API de Habitu para programadores. Solo el propietario lo ve; el contenido lo sirve el servidor (no está en el bundle). */
@Component({
  selector: 'fh-api-manual',
  imports: [NgTemplateOutlet, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="back" routerLink="..">← Ajustes</a>
    @if (!owner()) {
      <p class="error" role="alert">Solo el propietario de la organización puede ver el manual de la API.</p>
    } @else {
      @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }
      @if (manual(); as doc) {
        <header>
          <h1>{{ doc.title }}</h1>
          <p class="muted">{{ doc.summary }}</p>
        </header>

        <nav class="toc" aria-label="Contenido del manual">
          @for (section of doc.sections; track section.id) { <a [href]="'#' + section.id" (click)="jump($event, section.id)">{{ section.title }}</a> }
          <a href="#rutas" (click)="jump($event, 'rutas')">7. Rutas públicas</a>
          <a href="#errores" (click)="jump($event, 'errores')">8. Códigos de error</a>
          <a href="#glosario" (click)="jump($event, 'glosario')">9. Glosario</a>
        </nav>

        @for (section of doc.sections; track section.id) {
          <section class="card" [id]="section.id">
            <h2>{{ section.title }}</h2>
            @for (paragraph of section.paragraphs ?? []; track $index) { <p>@for (part of parts(paragraph); track $index) { @if (part.code) { <code>{{ part.text }}</code> } @else { {{ part.text }} } }</p> }
            @if (section.steps; as steps) {
              <ol>@for (step of steps; track $index) { <li>@for (part of parts(step); track $index) { @if (part.code) { <code>{{ part.text }}</code> } @else { {{ part.text }} } }</li> }</ol>
            }
            @if (section.table; as table) {
              <div class="scroll" tabindex="0" role="region" [attr.aria-label]="'Tabla: ' + section.title">
                <table>
                  <thead><tr>@for (head of table.headers; track head) { <th scope="col">{{ head }}</th> }</tr></thead>
                  <tbody>@for (row of table.rows; track $index) { <tr>@for (cell of row; track $index) { <td>{{ cell }}</td> }</tr> }</tbody>
                </table>
              </div>
            }
            @for (block of section.code ?? []; track block.label) { <ng-container *ngTemplateOutlet="codeBlock; context: { label: block.label, text: block.content, key: section.id + block.label }" /> }
          </section>
        }

        <section class="card" id="rutas">
          <h2>7. Rutas públicas</h2>
          <p class="muted">URL base <code>&lt;URL_BASE&gt;/api/v1</code>. En los ejemplos: <code>$HOST</code>, <code>$BASE_URL</code>, <code>$ORG_SLUG</code> y <code>$TOKEN</code> son variables de tu shell.</p>
          <label class="field">Filtrar rutas
            <input type="search" [value]="filter()" (input)="filter.set($any($event.target).value)" placeholder="Por ejemplo: goals, POST, journal" />
          </label>
          @for (group of groups(); track group.name) {
            <h3>{{ group.name }}</h3>
            @for (endpoint of group.items; track endpoint.method + endpoint.path) {
              <details class="endpoint">
                <summary>
                  <span class="method" [attr.data-method]="endpoint.method">{{ endpoint.method }}</span>
                  <code class="path">{{ shortPath(endpoint) }}</code>
                  <span class="muted what">{{ endpoint.summary }}</span>
                </summary>
                <dl>
                  <dt>Autenticación</dt><dd>{{ authLabel(endpoint) }}</dd>
                  <dt>Permiso</dt><dd>@if (endpoint.ownerOnly) { Solo el propietario de la organización } @else if (endpoint.capability) { Capacidad <code>{{ endpoint.capability }}</code> } @else { Ninguno adicional }</dd>
                  @if (endpoint.query.length) { <dt>Query</dt><dd>@for (q of endpoint.query; track q) { <code>{{ q }}</code>{{ ' ' }} }</dd> }
                  @for (note of endpoint.notes; track note) { <dt>Nota</dt><dd>{{ note }}</dd> }
                </dl>
                @if (endpoint.body !== null) { <ng-container *ngTemplateOutlet="codeBlock; context: { label: 'Cuerpo', text: pretty(endpoint.body), key: endpoint.path + endpoint.method + 'b' }" /> }
                <ng-container *ngTemplateOutlet="codeBlock; context: { label: 'Respuesta de ejemplo', text: pretty(endpoint.response), key: endpoint.path + endpoint.method + 'r' }" />
                <ng-container *ngTemplateOutlet="codeBlock; context: { label: 'curl', text: endpoint.curl, key: endpoint.path + endpoint.method + 'c' }" />
              </details>
            }
          } @empty {
            <p class="muted">Ninguna ruta coincide con el filtro.</p>
          }
        </section>

        <section class="card" id="errores">
          <h2>8. Códigos de error</h2>
          <p>Los errores llegan como <code>{{ errorShape }}</code>.</p>
          <div class="scroll" tabindex="0" role="region" aria-label="Tabla de errores">
            <table>
              <thead><tr><th scope="col">HTTP</th><th scope="col">Código</th><th scope="col">Significado</th></tr></thead>
              <tbody>@for (e of doc.errors; track e.code) { <tr><td>{{ e.status }}</td><td><code>{{ e.code }}</code></td><td>{{ e.meaning }}</td></tr> }</tbody>
            </table>
          </div>
        </section>

        <section class="card" id="glosario">
          <h2>9. Glosario</h2>
          <dl class="glossary">@for (g of doc.glossary; track g.term) { <dt>{{ g.term }}</dt><dd>{{ g.definition }}</dd> }</dl>
        </section>
      } @else if (loaded()) {
        <p class="muted">No se pudo cargar el manual.</p>
      } @else {
        <p class="muted" role="status">Cargando el manual…</p>
      }
    }

    <ng-template #codeBlock let-label="label" let-text="text" let-key="key">
      <div class="code">
        <div class="code-head">
          <span class="muted">{{ label }}</span>
          <button class="btn small" type="button" (click)="copy(text, key)" [attr.aria-label]="'Copiar ' + label">{{ copied() === key ? 'Copiado' : 'Copiar' }}</button>
        </div>
        <pre tabindex="0"><code>{{ text }}</code></pre>
      </div>
    </ng-template>
    <span class="sr-only" role="status" aria-live="polite">{{ copied() ? 'Copiado al portapapeles' : '' }}</span>
  `,
  styles: `
    :host { display: block; max-width: 980px; }
    .back { display: inline-block; margin-bottom: 8px; }
    section.card { margin-bottom: var(--gap); scroll-margin-top: 12px; }
    .toc { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 12px 0 var(--gap); font-size: .9rem; }
    code { background: var(--surface-2); border-radius: 4px; padding: 1px 5px; font-size: .88em; overflow-wrap: anywhere; }
    .scroll { overflow-x: auto; margin: 8px 0; }
    table { border-collapse: collapse; width: 100%; font-size: .9rem; }
    th, td { text-align: left; padding: 6px 10px; border-bottom: 1px solid var(--border); vertical-align: top; }
    .endpoint { border: 1px solid var(--border); border-radius: 8px; margin: 8px 0; padding: 0 12px; background: var(--surface); }
    .endpoint[open] { padding-bottom: 12px; }
    .endpoint summary { cursor: pointer; padding: 10px 0; display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; }
    .endpoint summary:focus-visible, button:focus-visible, pre:focus-visible, .scroll:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
    .method { font-weight: 700; font-size: .75rem; padding: 2px 8px; border-radius: 6px; border: 1px solid var(--border); background: var(--surface-2); min-width: 4.6em; text-align: center; }
    .method[data-method='GET'] { color: var(--ok); }
    .method[data-method='DELETE'] { color: var(--danger); }
    .method[data-method='POST'], .method[data-method='PUT'], .method[data-method='PATCH'] { color: var(--primary); }
    .path { background: transparent; padding: 0; }
    .what { flex-basis: 100%; }
    dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 14px; margin: 8px 0; }
    dt { color: var(--muted); }
    dd { margin: 0; }
    .glossary { grid-template-columns: minmax(8em, max-content) 1fr; }
    .code { margin: 10px 0; border: 1px solid var(--border); border-radius: 8px; overflow: hidden; }
    .code-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 4px 8px 4px 12px; background: var(--surface-2); font-size: .85rem; }
    pre { margin: 0; padding: 12px; overflow-x: auto; background: var(--surface); }
    pre code { background: transparent; padding: 0; overflow-wrap: normal; white-space: pre; }
    @media (max-width: 600px) { dl, .glossary { grid-template-columns: 1fr; } dt { margin-top: 6px; } }
  `,
})
export class ApiManualComponent implements OnInit {
  private readonly api = inject(HabituApi);
  protected readonly owner = injectIsOwner();
  protected readonly manual = signal<ApiManual | null>(null);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly copied = signal<string | null>(null);
  protected readonly filter = signal('');
  protected readonly errorShape = '{ "success": false, "error": { "code", "message", "statusCode", "details?" } }';
  private readonly run = guarded(this.error);
  private resetTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly groups = computed(() => {
    const term = this.filter().trim().toLowerCase();
    const groups = new Map<string, Endpoint[]>();
    for (const endpoint of this.manual()?.endpoints ?? []) {
      if (term && !`${endpoint.method} ${endpoint.path} ${endpoint.summary} ${endpoint.group}`.toLowerCase().includes(term)) continue;
      groups.set(endpoint.group, [...(groups.get(endpoint.group) ?? []), endpoint]);
    }
    return [...groups].map(([name, items]) => ({ name, items }));
  });

  async ngOnInit(): Promise<void> {
    if (this.owner()) {
      await this.run(async () => this.manual.set(await this.api.apiManual()), 'No se pudo cargar el manual de la API');
    }
    this.loaded.set(true);
  }

  protected pretty = (value: unknown) => JSON.stringify(value, null, 2);
  protected shortPath = (endpoint: Endpoint) => endpoint.path.replace('/api/v1/organizations/:orgSlug', '');
  protected authLabel = (endpoint: Endpoint) =>
    endpoint.auth === 'token' ? 'Token de app (Authorization: Bearer)' : endpoint.auth === 'firma-v2' ? 'Firma v2 del host (solo servicio a servicio)' : 'Ninguna';

  /** Trocea un texto en partes normales y partes `entre acentos graves` para mostrarlas como código. */
  protected parts(text: string): { text: string; code: boolean }[] {
    return text.split('`').map((part, index) => ({ text: part, code: index % 2 === 1 })).filter((part) => part.text);
  }

  protected jump(event: Event, id: string): void {
    event.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected async copy(text: string, key: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    this.copied.set(key);
    clearTimeout(this.resetTimer);
    this.resetTimer = setTimeout(() => this.copied.set(null), 2000);
  }
}
