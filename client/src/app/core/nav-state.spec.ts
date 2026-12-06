import { TestBed } from '@angular/core/testing';
import { NavState } from './nav-state';

function stubMatchMedia(matches: boolean) {
  let listener: ((event: { matches: boolean }) => void) | undefined;
  vi.stubGlobal('matchMedia', () => ({
    matches,
    addEventListener: (_: string, fn: typeof listener) => (listener = fn),
  }));
  return { emit: (value: boolean) => listener?.({ matches: value }) };
}

describe('NavState', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('en escritorio alterna el plegado y empieza abierto', () => {
    stubMatchMedia(false);
    const nav = TestBed.inject(NavState);
    expect(nav.open()).toBe(true);
    nav.toggle();
    expect(nav.open()).toBe(false);
    expect(nav.drawerOpen()).toBe(false);
  });

  it('en pantalla compacta empieza cerrado y abre y cierra el cajón', () => {
    stubMatchMedia(true);
    const nav = TestBed.inject(NavState);
    expect(nav.open()).toBe(false);
    nav.toggle();
    expect(nav.open()).toBe(true);
    nav.close();
    expect(nav.open()).toBe(false);
  });

  it('al cruzar el punto de corte cierra el cajón', () => {
    const media = stubMatchMedia(true);
    const nav = TestBed.inject(NavState);
    nav.toggle();
    media.emit(false);
    expect(nav.compact()).toBe(false);
    expect(nav.drawerOpen()).toBe(false);
    expect(nav.open()).toBe(true);
  });
});
