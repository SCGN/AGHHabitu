import { mark, startupTimings } from './perf-marks';

describe('perf-marks', () => {
  it('registra los hitos con el prefijo y los devuelve en orden', () => {
    mark('prueba-a');
    mark('prueba-b');
    const timings = startupTimings();
    expect(Object.keys(timings).filter((name) => name.startsWith('prueba-'))).toEqual(['prueba-a', 'prueba-b']);
    expect(timings['prueba-b']).toBeGreaterThanOrEqual(timings['prueba-a']!);
  });

  it('no falla sin Performance API', () => {
    vi.stubGlobal('performance', undefined);
    expect(() => mark('x')).not.toThrow();
    expect(startupTimings()).toEqual({});
    vi.unstubAllGlobals();
  });
});
