import { TestBed } from '@angular/core/testing';
import { IamSession } from '../session';
import { clearDataCache } from './cache-storage';
import { DataCache } from './data-cache';

function setup(profile: { id: string } | null = { id: 'u1' }, orgSlug = 'acc1') {
  TestBed.configureTestingModule({ providers: [{ provide: IamSession, useValue: { profile: () => profile, orgSlug } }] });
  return TestBed.inject(DataCache);
}

describe('DataCache', () => {
  beforeEach(() => localStorage.clear());

  it('sin nada guardado entrega solo lo fresco y lo guarda', async () => {
    const cache = setup();
    const seen: Array<[string, boolean]> = [];
    await cache.swr('lista', async () => 'fresco', (value, stale) => seen.push([value, stale]));
    expect(seen).toEqual([['fresco', false]]);
  });

  it('con algo guardado entrega primero lo guardado y después lo fresco', async () => {
    const cache = setup();
    await cache.swr('lista', async () => 'viejo', () => undefined);
    const seen: Array<[string, boolean]> = [];
    await cache.swr('lista', async () => 'nuevo', (value, stale) => seen.push([value, stale]));
    expect(seen).toEqual([['viejo', true], ['nuevo', false]]);
  });

  it('si la petición falla y había caché, conserva lo mostrado sin error; sin caché, propaga el error', async () => {
    const cache = setup();
    await expect(cache.swr('lista', async () => Promise.reject(new Error('sin red')), () => undefined)).rejects.toThrow('sin red');
    await cache.swr('lista', async () => 'guardado', () => undefined);
    const seen: Array<[string, boolean]> = [];
    await expect(cache.swr('lista', async () => Promise.reject(new Error('sin red')), (value, stale) => seen.push([value, stale]))).resolves.toBeUndefined();
    expect(seen).toEqual([['guardado', true]]);
  });

  it('no mezcla personas ni cuentas', async () => {
    await setup({ id: 'u1' }, 'acc1').swr('lista', async () => 'de-u1', () => undefined);
    TestBed.resetTestingModule();
    const seen: string[] = [];
    await setup({ id: 'u2' }, 'acc1').swr('lista', async () => 'de-u2', (value, stale) => stale && seen.push(value));
    TestBed.resetTestingModule();
    await setup({ id: 'u1' }, 'acc2').swr('lista', async () => 'de-acc2', (value, stale) => stale && seen.push(value));
    expect(seen).toEqual([]);
  });

  it('sin sesión no guarda nada', async () => {
    const cache = setup(null);
    await cache.swr('lista', async () => 'x', () => undefined);
    expect(Object.keys(localStorage)).toEqual([]);
  });

  it('invalidate descarta lo guardado y clearDataCache lo borra todo', async () => {
    const cache = setup();
    await cache.swr('a', async () => 1, () => undefined);
    await cache.swr('b', async () => 2, () => undefined);
    cache.invalidate('a');
    expect(Object.keys(localStorage)).toHaveLength(1);
    clearDataCache();
    expect(Object.keys(localStorage)).toHaveLength(0);
  });

  it('descarta lo guardado con una versión o antigüedad que ya no vale', async () => {
    const cache = setup();
    await cache.swr('lista', async () => 'x', () => undefined);
    const [key] = Object.keys(localStorage);
    const entry = JSON.parse(localStorage.getItem(key!)!);
    localStorage.setItem(key!, JSON.stringify({ ...entry, savedAt: Date.now() - 8 * 24 * 60 * 60_000 }));
    const seen: boolean[] = [];
    await cache.swr('lista', async () => 'y', (_value, stale) => seen.push(stale));
    expect(seen).toEqual([false]);
  });
});
