export interface IsoWeek {
  weekNumber: number;
  year: number;
}

/** Semana ISO 8601 (la misma cuenta que usa el servidor para archivar la semana en curso). */
export function isoWeekOf(date: Date): IsoWeek {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return { weekNumber: Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7), year: d.getUTCFullYear() };
}

/** Semana anterior o posterior (cruza el cambio de año usando el jueves de la semana). */
export function shiftWeek(week: IsoWeek, delta: number): IsoWeek {
  const jan4 = new Date(Date.UTC(week.year, 0, 4));
  const monday = new Date(jan4.getTime() - ((jan4.getUTCDay() || 7) - 1) * 86_400_000 + (week.weekNumber - 1 + delta) * 7 * 86_400_000);
  return isoWeekOf(new Date(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate()));
}

/** Los 7 días (lunes a domingo) de la semana que contiene `date`, como AAAA-MM-DD locales. */
export function weekDays(date: Date = new Date()): string[] {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() || 7) - 1));
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  });
}
