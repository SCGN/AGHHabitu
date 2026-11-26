import { Type, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ApiManual, ApiError, HabituApi } from '../../core/habitu-api';
import { isOwner, ownerGuard } from '../../core/owner';
import { HABITU_SESSION } from '../../core/session';
import { LayoutComponent } from '../growth/layout.component';
import { ApiManualComponent } from './api-manual.component';
import { SettingsComponent } from './settings.component';

const manual: ApiManual = {
  title: 'Manual de la API de AGHHabitu',
  summary: 'Guía',
  sections: [{ id: 'que-es', title: '1. Qué es Habitu', paragraphs: ['Usa `Authorization` en cada llamada.'], steps: ['Paso uno'] }],
  endpoints: [
    { group: 'Áreas', method: 'GET', path: '/api/v1/organizations/:orgSlug/areas', auth: 'token', capability: 'growth.view', ownerOnly: false, summary: 'Lista las áreas', query: [], body: null, response: { success: true }, notes: [], curl: 'curl -X GET "$BASE_URL/organizations/$ORG_SLUG/areas"' },
    { group: 'Diario', method: 'POST', path: '/api/v1/organizations/:orgSlug/journal', auth: 'token', capability: 'journal.write', ownerOnly: false, summary: 'Crea una entrada', query: [], body: { content: 'x' }, response: { success: true }, notes: [], curl: 'curl -X POST "$BASE_URL/organizations/$ORG_SLUG/journal"' },
  ],
  errors: [{ status: 403, code: 'OWNER_REQUIRED', meaning: 'Solo el propietario' }],
  glossary: [{ term: 'Host', definition: 'GradualHQ' }],
};

describe('Ajustes y manual de la API (solo propietario)', () => {
  const api = { apiManual: vi.fn() };

  function mount<T>(component: Type<T>, role: string) {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideRouter([]), { provide: HabituApi, useValue: api }, { provide: HABITU_SESSION, useValue: { role, user: { id: 'u1' } } }],
    });
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    return fixture;
  }
  const text = (fixture: { nativeElement: HTMLElement }) => fixture.nativeElement.textContent ?? '';
  const flush = async (fixture: { detectChanges(): void }) => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    fixture.detectChanges();
  };

  beforeEach(() => {
    api.apiManual.mockReset();
    api.apiManual.mockResolvedValue(manual);
  });

  it('isOwner solo es cierto para el rol owner', () => {
    expect(isOwner({ role: 'owner' })).toBe(true);
    for (const role of ['admin', 'member', 'viewer']) expect(isOwner({ role })).toBe(false);
  });

  it('la guarda de rutas bloquea a quien no es propietario', () => {
    for (const [role, expected] of [['owner', true], ['admin', false], ['member', false]] as const) {
      TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), { provide: HABITU_SESSION, useValue: { role } }] });
      expect(TestBed.runInInjectionContext(() => ownerGuard({} as never, {} as never))).toBe(expected);
      TestBed.resetTestingModule();
    }
  });

  it('el enlace «Manual de la API» del menú solo aparece para el propietario', () => {
    const owner = mount(LayoutComponent, 'owner');
    expect(text(owner)).toContain('Manual de la API');
    TestBed.resetTestingModule();
    for (const role of ['admin', 'member']) {
      const other = mount(LayoutComponent, role);
      expect(text(other)).not.toContain('Manual de la API');
      TestBed.resetTestingModule();
    }
  });

  it('Ajustes muestra «Manual de la API» al propietario y lo oculta al resto', () => {
    expect(text(mount(SettingsComponent, 'owner'))).toContain('Manual de la API');
    TestBed.resetTestingModule();
    const other = mount(SettingsComponent, 'admin');
    expect(text(other)).not.toContain('Manual de la API');
    expect(text(other)).toContain('No hay ajustes disponibles');
  });

  it('el manual se pide al servidor y se muestra al propietario, con botones de copiar', async () => {
    const fixture = mount(ApiManualComponent, 'owner');
    await flush(fixture);
    expect(api.apiManual).toHaveBeenCalledOnce();
    expect(text(fixture)).toContain('Manual de la API de AGHHabitu');
    expect(text(fixture)).toContain('Lista las áreas');
    expect(fixture.nativeElement.querySelector('code')?.textContent).toBe('Authorization');
    expect(fixture.nativeElement.querySelectorAll('button[aria-label^="Copiar"]').length).toBeGreaterThan(0);
  });

  it('copiar escribe el ejemplo en el portapapeles y lo indica', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const fixture = mount(ApiManualComponent, 'owner');
    await flush(fixture);
    const button = fixture.nativeElement.querySelector('button[aria-label="Copiar curl"]') as HTMLButtonElement;
    button.click();
    await flush(fixture);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('curl -X'));
    expect(button.textContent).toContain('Copiado');
  });

  it('el filtro reduce las rutas mostradas', async () => {
    const fixture = mount(ApiManualComponent, 'owner');
    await flush(fixture);
    const input = fixture.nativeElement.querySelector('input[type="search"]') as HTMLInputElement;
    input.value = 'journal';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(text(fixture)).toContain('Crea una entrada');
    expect(text(fixture)).not.toContain('Lista las áreas');
  });

  it('un no propietario no ve el manual ni lo pide al servidor', async () => {
    const fixture = mount(ApiManualComponent, 'admin');
    await flush(fixture);
    expect(api.apiManual).not.toHaveBeenCalled();
    expect(text(fixture)).toContain('Solo el propietario');
    expect(text(fixture)).not.toContain('Lista las áreas');
  });

  it('si el servidor responde 403 se muestra el error y no el contenido', async () => {
    api.apiManual.mockRejectedValue(new ApiError('Solo el propietario de la organización puede ver el manual de la API', 403, 'OWNER_REQUIRED'));
    const fixture = mount(ApiManualComponent, 'owner');
    await flush(fixture);
    expect(text(fixture)).toContain('Solo el propietario de la organización');
    expect(text(fixture)).not.toContain('Lista las áreas');
  });
});
