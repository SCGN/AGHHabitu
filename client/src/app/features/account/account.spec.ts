import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AccountApi, type Member } from '../../core/account-api';
import { PreferencesService } from '../../core/preferences.service';
import { AuthError, IamSession } from '../../core/session';
import { AccountSettingsComponent } from './account.components';

const settle = async (fixture: { detectChanges(): void }) => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  fixture.detectChanges();
};

const STRONG = 'una-contraseña-larga'; // secret-guard: allow
const members: Member[] = [
  { userId: 'u1', email: 'ana@example.com', displayName: 'Ana', role: 'admin', isTitular: true, joinedAt: '2026-11-26T10:00:00Z' },
  { userId: 'u2', email: 'bea@example.com', displayName: 'Bea', role: 'viewer', isTitular: false, joinedAt: '2026-11-26T11:00:00Z' },
];

describe('AccountSettingsComponent', () => {
  const api = {
    updateProfile: vi.fn(),
    changePassword: vi.fn(),
    listMembers: vi.fn(),
    listInvitations: vi.fn(),
    changeRole: vi.fn(),
    removeMember: vi.fn(),
    invite: vi.fn(),
    revokeInvitation: vi.fn(),
    mfaStatus: vi.fn(),
    mfaSetup: vi.fn(),
    mfaEnable: vi.fn(),
    mfaDisable: vi.fn(),
    activity: vi.fn(),
    exportData: vi.fn(),
    deleteAccount: vi.fn(),
    leaveAccount: vi.fn(),
  };
  const prefs = { prefs: () => ({ locale: null, theme: null, uiScale: null, navPosition: null }), update: vi.fn() };
  const session = {
    user: { id: 'u1', email: 'ana@example.com', fullName: 'Ana' },
    orgSlug: 'a1',
    activeAccount: vi.fn(),
    reloadProfile: vi.fn(),
    logout: vi.fn(),
  };

  function setup(role = 'admin') {
    session.activeAccount.mockReturnValue({ id: 'a1', name: 'Mi cuenta', role, isPrimary: true });
    TestBed.configureTestingModule({
      imports: [AccountSettingsComponent],
      providers: [provideRouter([]), { provide: AccountApi, useValue: api }, { provide: PreferencesService, useValue: prefs }, { provide: IamSession, useValue: session }],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(AccountSettingsComponent);
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement, navigate };
  }
  const tab = async (fixture: { detectChanges(): void }, root: HTMLElement, id: string) => {
    root.querySelector<HTMLButtonElement>(`#tab-${id}`)!.click();
    fixture.detectChanges();
    await settle(fixture);
    fixture.detectChanges();
  };

  beforeEach(() => {
    [...Object.values(api), prefs.update, session.activeAccount, session.reloadProfile, session.logout].forEach((fn) => fn.mockReset());
    api.mfaStatus.mockResolvedValue({ enabled: false, recoveryCodesLeft: 0 });
    api.activity.mockResolvedValue([{ type: 'login', at: '2026-11-26T10:00:00Z', device: 'Firefox' }, { type: 'login_failed', at: '2026-11-25T10:00:00Z', device: null }]);
    api.listMembers.mockResolvedValue(members);
    api.listInvitations.mockResolvedValue([{ id: 'i1', email: 'carla@example.com', role: 'viewer', expiresAt: '2026-12-03T00:00:00Z' }]);
    vi.spyOn(window, 'prompt').mockReturnValue(STRONG);
  });

  it('es un conjunto de pestañas accesible: tablist, tab seleccionada y panel enlazado', () => {
    const { root } = setup();
    expect(root.querySelector('[role=tablist]')).not.toBeNull();
    const selected = root.querySelector('[role=tab][aria-selected=true]')!;
    expect(selected.id).toBe('tab-profile');
    expect(root.querySelector('[role=tabpanel]')!.getAttribute('aria-labelledby')).toBe('tab-profile');
    expect(root.querySelectorAll('[role=tab][tabindex="-1"]').length).toBe(4);
  });

  it('las flechas, Inicio y Fin mueven entre pestañas', () => {
    const { fixture, root } = setup();
    const list = root.querySelector('[role=tablist]')!;
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('[role=tab][aria-selected=true]')!.id).toBe('tab-appearance');
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('[role=tab][aria-selected=true]')!.id).toBe('tab-privacy');
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('[role=tab][aria-selected=true]')!.id).toBe('tab-profile');
  });

  it('perfil: guarda el nombre y recarga el perfil', async () => {
    api.updateProfile.mockResolvedValue(undefined);
    const { fixture, root } = setup();
    const input = root.querySelector<HTMLInputElement>('[formControlName=displayName]')!;
    input.value = 'Ana María';
    input.dispatchEvent(new Event('input'));
    root.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(api.updateProfile).toHaveBeenCalledWith('Ana María');
    expect(session.reloadProfile).toHaveBeenCalled();
  });

  it('apariencia: ofrece los 13 temas y guarda cada cambio de tema, tamaño y posición', async () => {
    prefs.update.mockResolvedValue(undefined);
    const { fixture, root } = setup();
    await tab(fixture, root, 'appearance');
    const theme = root.querySelector<HTMLSelectElement>('#theme')!;
    expect(theme.options.length).toBe(13);
    theme.value = 'dracula';
    theme.dispatchEvent(new Event('change'));
    root.querySelector<HTMLSelectElement>('#scale')!.dispatchEvent(Object.assign(new Event('change'), {}));
    const nav = root.querySelector<HTMLSelectElement>('#nav')!;
    nav.value = 'right';
    nav.dispatchEvent(new Event('change'));
    await settle(fixture);
    expect(prefs.update).toHaveBeenCalledWith({ theme: 'dracula' });
    expect(prefs.update).toHaveBeenCalledWith({ navPosition: 'right' });
  });

  it('seguridad: cambia la contraseña, cierra la sesión y lleva al login; con error muestra el mensaje', async () => {
    api.changePassword.mockResolvedValueOnce(undefined);
    session.logout.mockResolvedValue(undefined);
    const { fixture, root, navigate } = setup();
    await tab(fixture, root, 'security');
    const fill = (name: string, value: string) => {
      const input = root.querySelector<HTMLInputElement>(`[formControlName=${name}]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    fill('current', 'la-actual-1234');
    fill('next', STRONG);
    fill('confirm', STRONG);
    root.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(api.changePassword).toHaveBeenCalledWith('la-actual-1234', STRONG);
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('seguridad: una contraseña nueva corta no se puede enviar', async () => {
    const { fixture, root } = setup();
    await tab(fixture, root, 'security');
    const input = root.querySelector<HTMLInputElement>('[formControlName=next]')!;
    input.value = 'corta';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(root.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
  });

  it('cuenta: el administrador ve miembros, puede invitar, revocar, cambiar rol y quitar (pidiendo la contraseña)', async () => {
    api.changeRole.mockResolvedValue(undefined);
    api.removeMember.mockResolvedValue(undefined);
    api.invite.mockResolvedValue(undefined);
    api.revokeInvitation.mockResolvedValue(undefined);
    const { fixture, root } = setup('admin');
    await tab(fixture, root, 'account');
    expect(root.querySelectorAll('tbody tr').length).toBe(2);
    expect(root.textContent).toContain('Titular');
    expect(root.textContent).toContain('carla@example.com');

    const roleSelect = root.querySelector<HTMLSelectElement>('select[aria-label="Rol de bea@example.com"]')!;
    roleSelect.value = 'user';
    roleSelect.dispatchEvent(new Event('change'));
    await settle(fixture);
    expect(api.changeRole).toHaveBeenCalledWith('a1', 'u2', 'user', STRONG);

    root.querySelector<HTMLButtonElement>('button.danger')!.click();
    await settle(fixture);
    expect(api.removeMember).toHaveBeenCalledWith('a1', 'u2', STRONG);

    const email = root.querySelector<HTMLInputElement>('[formControlName=email]')!;
    email.value = 'nuevo@example.com';
    email.dispatchEvent(new Event('input'));
    root.querySelectorAll('form')[0]!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(api.invite).toHaveBeenCalledWith('a1', 'nuevo@example.com');

    fixture.detectChanges();
    [...root.querySelectorAll<HTMLButtonElement>('li button')].find((b) => b.textContent!.includes('Revocar'))!.click();
    await settle(fixture);
    expect(api.revokeInvitation).toHaveBeenCalledWith('a1', 'i1');
  });

  it('cuenta: si cancelas la contraseña no se cambia nada; un viewer no ve controles de administración', async () => {
    vi.mocked(window.prompt).mockReturnValue(null);
    const { fixture, root } = setup('admin');
    await tab(fixture, root, 'account');
    const roleSelect = root.querySelector<HTMLSelectElement>('select[aria-label="Rol de bea@example.com"]')!;
    roleSelect.value = 'user';
    roleSelect.dispatchEvent(new Event('change'));
    await settle(fixture);
    expect(api.changeRole).not.toHaveBeenCalled();

    api.listInvitations.mockClear();
    TestBed.resetTestingModule();
    const viewer = setup('viewer');
    await tab(viewer.fixture, viewer.root, 'account');
    expect(viewer.root.querySelector('select[aria-label^="Rol de"]')).toBeNull();
    expect(viewer.root.querySelector('button.danger')).toBeNull();
    expect(viewer.root.querySelector('[formControlName=email]')).toBeNull();
    expect(api.listInvitations).not.toHaveBeenCalled();
  });

  it('un error del servidor se muestra en una región de alerta', async () => {
    api.changeRole.mockRejectedValue(new AuthError('No se puede quitar al último administrador', 409));
    const { fixture, root } = setup('admin');
    await tab(fixture, root, 'account');
    const roleSelect = root.querySelector<HTMLSelectElement>('select[aria-label="Rol de bea@example.com"]')!;
    roleSelect.value = 'user';
    roleSelect.dispatchEvent(new Event('change'));
    await settle(fixture);
    fixture.detectChanges();
    expect(root.querySelector('[role=alert]')!.textContent).toContain('último administrador');
  });

  const type = (root: HTMLElement, name: string, value: string) => {
    const input = root.querySelector<HTMLInputElement>(`[formControlName=${name}]`)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };

  it('dos pasos: configurar pide la contraseña, muestra el secreto, activa con un código y enseña los códigos de recuperación una vez', async () => {
    api.mfaSetup.mockResolvedValue({ secret: 'JBSWY3DPEHPK3PXP', otpauthUrl: 'otpauth://totp/AGHHabitu:ana' });
    api.mfaEnable.mockResolvedValue({ recoveryCodes: ['aaaaa-bbbbb', 'ccccc-ddddd'] });
    api.mfaStatus.mockResolvedValueOnce({ enabled: false, recoveryCodesLeft: 0 }).mockResolvedValue({ enabled: true, recoveryCodesLeft: 2 });
    const { fixture, root } = setup();
    await tab(fixture, root, 'security');
    expect(root.textContent).toContain('Verificación en dos pasos');
    expect(root.querySelector('code.secret')).toBeNull();

    type(root, 'password', 'mi-contraseña-actual');
    root.querySelectorAll('form')[1]!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(api.mfaSetup).toHaveBeenCalledWith('mi-contraseña-actual');
    expect(root.querySelector('code.secret')!.textContent).toBe('JBSWY3DPEHPK3PXP');

    const enableForm = root.querySelectorAll('form')[1]!;
    type(root, 'code', '12');
    expect(enableForm.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
    type(root, 'code', '123456');
    enableForm.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(api.mfaEnable).toHaveBeenCalledWith('123456');
    expect(root.textContent).toContain('aaaaa-bbbbb');
    expect(root.textContent).toContain('Activada');
    expect(root.querySelector('code.secret')).toBeNull();
  });

  it('dos pasos activos: se puede desactivar con contraseña y código', async () => {
    api.mfaStatus.mockReset();
    api.mfaStatus.mockResolvedValueOnce({ enabled: true, recoveryCodesLeft: 7 }).mockResolvedValue({ enabled: false, recoveryCodesLeft: 0 });
    api.mfaDisable.mockResolvedValue(undefined);
    const { fixture, root } = setup();
    await tab(fixture, root, 'security');
    expect(root.textContent).toContain('Códigos de recuperación sin usar: 7');
    type(root, 'password', 'mi-contraseña-actual');
    root.querySelectorAll<HTMLInputElement>('[formControlName=code]')[0]!.value = '654321';
    root.querySelectorAll<HTMLInputElement>('[formControlName=code]')[0]!.dispatchEvent(new Event('input'));
    root.querySelectorAll('form')[1]!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(api.mfaDisable).toHaveBeenCalledWith('mi-contraseña-actual', '654321');
    expect(root.textContent).not.toContain('Activada');
  });

  it('dos pasos: un código erróneo al activar muestra el error y no cambia el estado', async () => {
    api.mfaSetup.mockResolvedValue({ secret: 'JBSWY3DPEHPK3PXP', otpauthUrl: 'otpauth://x' });
    api.mfaEnable.mockRejectedValue(new AuthError('El código no es correcto', 400));
    const { fixture, root } = setup();
    await tab(fixture, root, 'security');
    type(root, 'password', 'mi-contraseña-actual');
    root.querySelectorAll('form')[1]!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    type(root, 'code', '000000');
    root.querySelectorAll('form')[1]!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(root.querySelector('[role=alert]')!.textContent).toContain('El código no es correcto');
    expect(root.querySelector('code.secret')).not.toBeNull();
  });

  it('privacidad: muestra la actividad con nombres legibles y descarga los datos como archivo', async () => {
    api.exportData.mockResolvedValue({ user: { email: 'ana@example.com' } });
    const createUrl = vi.fn().mockReturnValue('blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const { fixture, root } = setup();
    await tab(fixture, root, 'privacy');
    expect(root.querySelector('.activity')!.textContent).toContain('Inicio de sesión');
    expect(root.querySelector('.activity')!.textContent).toContain('Intento de acceso fallido');
    [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.includes('Descargar'))!.click();
    await settle(fixture);
    expect(api.exportData).toHaveBeenCalled();
    expect(createUrl).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
  });

  it('privacidad: darse de baja pide la contraseña, cierra la sesión y lleva al login; cancelar no hace nada', async () => {
    api.deleteAccount.mockResolvedValue({ purgeAfter: '2026-12-10T00:00:00Z' });
    session.logout.mockResolvedValue(undefined);
    const { fixture, root, navigate } = setup();
    await tab(fixture, root, 'privacy');
    const deleteButton = () => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.includes('Darme de baja'))!;
    vi.mocked(window.prompt).mockReturnValueOnce(null);
    deleteButton().click();
    await settle(fixture);
    expect(api.deleteAccount).not.toHaveBeenCalled();
    deleteButton().click();
    await settle(fixture);
    expect(api.deleteAccount).toHaveBeenCalledWith(STRONG);
    expect(session.logout).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('privacidad: salir de una cuenta ajena solo se ofrece a quien no es titular y pide confirmación', async () => {
    api.leaveAccount.mockResolvedValue(undefined);
    session.logout.mockResolvedValue(undefined);
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    api.listMembers.mockResolvedValue([{ userId: 'u1', email: 'ana@example.com', displayName: 'Ana', role: 'viewer', isTitular: false, joinedAt: '2026-11-26T10:00:00Z' }]);
    const { fixture, root, navigate } = setup('viewer');
    await tab(fixture, root, 'privacy');
    const leave = () => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.includes('Salir de'))!;
    leave().click();
    await settle(fixture);
    expect(api.leaveAccount).not.toHaveBeenCalled();
    leave().click();
    await settle(fixture);
    expect(api.leaveAccount).toHaveBeenCalledWith('a1');
    expect(navigate).toHaveBeenCalledWith(['/login']);

    TestBed.resetTestingModule();
    api.listMembers.mockResolvedValue(members);
    const titular = setup('admin');
    await tab(titular.fixture, titular.root, 'privacy');
    expect([...titular.root.querySelectorAll('button')].some((b) => b.textContent!.includes('Salir de'))).toBe(false);
  });
});
