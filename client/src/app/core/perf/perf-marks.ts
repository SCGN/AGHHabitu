const PREFIX = 'gradualhq:';

/** Marca un hito del arranque en la línea de tiempo del navegador (visible en DevTools → Performance → Timings). */
export function mark(name: string): void {
  try {
    performance.mark(`${PREFIX}${name}`);
  } catch {
    // entorno sin Performance API: las marcas son solo diagnóstico
  }
}

/** Milisegundos desde el inicio de la navegación de cada hito marcado, en orden. Útil en consola: `startupTimings()`. */
export function startupTimings(): Record<string, number> {
  try {
    return Object.fromEntries(
      performance
        .getEntriesByType('mark')
        .filter((entry) => entry.name.startsWith(PREFIX))
        .map((entry) => [entry.name.slice(PREFIX.length), Math.round(entry.startTime)]),
    );
  } catch {
    return {};
  }
}
