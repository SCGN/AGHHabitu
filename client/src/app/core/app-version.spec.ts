import { TestBed } from '@angular/core/testing';
import { AppVersion, buildStamp, versionLabel } from './app-version';

describe('versión de la aplicación', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('el sello es mmyyddhhmm en UTC', () => {
    expect(buildStamp(new Date('2026-12-04T15:07:00Z'))).toBe('1226041507');
    expect(buildStamp(new Date('2027-01-09T03:05:00Z'))).toBe('0127090305');
  });

  it('la etiqueta une versión y sello; sin fecha válida solo la versión', () => {
    expect(versionLabel('1.0.1', '2026-12-04T15:07:00.000Z')).toBe('v1.0.1.1226041507');
    expect(versionLabel('1.0.1')).toBe('v1.0.1');
    expect(versionLabel('1.0.1', 'no es fecha')).toBe('v1.0.1');
  });

  it('lee version.json al crearse', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ version: '1.0.1', builtAt: '2026-12-04T15:07:00.000Z' }))));
    const version = TestBed.inject(AppVersion);
    await vi.waitFor(() => expect(version.label()).toBe('v1.0.1.1226041507'));
  });

  it('sin version.json o con error de red no muestra nada ni falla', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const version = TestBed.inject(AppVersion);
    await Promise.resolve();
    expect(version.label()).toBe('');
  });
});
