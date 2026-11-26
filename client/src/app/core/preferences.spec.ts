import { TestBed } from '@angular/core/testing';
import { AccountApi } from './account-api';
import { IamSession } from './session';
import { PreferencesService, THEMES } from './preferences.service';

describe('PreferencesService', () => {
  const api = { getPreferences: vi.fn(), savePreferences: vi.fn() };
  const root = document.documentElement;

  const create = () => {
    TestBed.configureTestingModule({ providers: [{ provide: AccountApi, useValue: api }] });
    return TestBed.inject(PreferencesService);
  };

  beforeEach(() => {
    api.getPreferences.mockReset();
    api.savePreferences.mockReset().mockResolvedValue({});
    localStorage.clear();
    root.removeAttribute('data-theme');
    root.removeAttribute('data-scale');
  });

  it('ofrece los 13 temas del manual, con system, light y dark siempre disponibles', () => {
    expect(THEMES.length).toBe(13);
    expect(THEMES.slice(0, 3).map((t) => t.id)).toEqual(['system', 'light', 'dark']);
  });

  it('al arrancar aplica al instante lo guardado en el dispositivo', () => {
    localStorage.setItem('aghhabitu.prefs', JSON.stringify({ theme: 'nord', uiScale: 'large' }));
    create();
    expect(root.getAttribute('data-theme')).toBe('nord');
    expect(root.getAttribute('data-scale')).toBe('large');
  });

  it('un almacenamiento corrupto no rompe el arranque', () => {
    localStorage.setItem('aghhabitu.prefs', '{no es json');
    expect(() => create()).not.toThrow();
    expect(root.hasAttribute('data-theme')).toBe(false);
  });

  it('load() deja que el servidor mande sobre lo local', async () => {
    localStorage.setItem('aghhabitu.prefs', JSON.stringify({ theme: 'nord' }));
    api.getPreferences.mockResolvedValue({ locale: 'es', theme: 'dracula', uiScale: null, navPosition: 'right' });
    const service = create();
    await service.load();
    expect(root.getAttribute('data-theme')).toBe('dracula');
    expect(service.prefs().navPosition).toBe('right');
    expect(JSON.parse(localStorage.getItem('aghhabitu.prefs')!).theme).toBe('dracula');
  });

  it('load() sin conexión conserva las preferencias locales', async () => {
    localStorage.setItem('aghhabitu.prefs', JSON.stringify({ theme: 'nord' }));
    api.getPreferences.mockRejectedValue(new Error('offline'));
    const service = create();
    await service.load();
    expect(service.prefs().theme).toBe('nord');
  });

  it('update() aplica antes de guardar (sin esperar a la red) y envía solo lo cambiado', async () => {
    const service = create();
    const pending = service.update({ theme: 'gruvbox-dark' });
    expect(root.getAttribute('data-theme')).toBe('gruvbox-dark');
    await pending;
    expect(api.savePreferences).toHaveBeenCalledWith({ theme: 'gruvbox-dark' });
  });

  it('quitar una preferencia (null) elimina el atributo y vuelve al valor del sistema', async () => {
    const service = create();
    await service.update({ theme: 'dracula' });
    await service.update({ theme: null });
    expect(root.hasAttribute('data-theme')).toBe(false);
  });
});

describe('AccountApi', () => {
  it('cada llamada pide el token de acceso (auth: true) a la sesión', async () => {
    const request = vi.fn().mockResolvedValue([]);
    TestBed.configureTestingModule({ providers: [{ provide: IamSession, useValue: { request } }] });
    const api = TestBed.inject(AccountApi);
    await api.listMembers('acc');
    await api.changeRole('acc', 'u', 'user', 'pw');
    await api.invite('acc', 'a@b.co');
    for (const [, init] of request.mock.calls) expect(init.auth).toBe(true);
    expect(request.mock.calls.map(([path, init]) => `${init.method ?? 'GET'} ${path}`)).toEqual([
      'GET /accounts/acc/members',
      'PUT /accounts/acc/members/u',
      'POST /accounts/acc/invitations',
    ]);
    expect(JSON.parse(request.mock.calls[1]![1].body)).toEqual({ role: 'user', password: 'pw' });
  });
});
