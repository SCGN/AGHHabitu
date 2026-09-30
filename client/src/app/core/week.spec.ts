import { isoWeekOf, shiftWeek, weekDays } from './week';

describe('semanas ISO', () => {
  it('calcula la semana y el año ISO, también en los límites de año', () => {
    expect(isoWeekOf(new Date(2026, 8, 21))).toEqual({ weekNumber: 39, year: 2026 });
    expect(isoWeekOf(new Date(2026, 0, 1))).toEqual({ weekNumber: 1, year: 2026 });
    expect(isoWeekOf(new Date(2021, 0, 3))).toEqual({ weekNumber: 53, year: 2020 });
    expect(isoWeekOf(new Date(2024, 11, 30))).toEqual({ weekNumber: 1, year: 2025 });
  });

  it('avanzar y retroceder cruza el cambio de año', () => {
    expect(shiftWeek({ weekNumber: 52, year: 2026 }, 1)).toEqual({ weekNumber: 53, year: 2026 });
    expect(shiftWeek({ weekNumber: 53, year: 2026 }, 1)).toEqual({ weekNumber: 1, year: 2027 });
    expect(shiftWeek({ weekNumber: 1, year: 2027 }, -1)).toEqual({ weekNumber: 53, year: 2026 });
    expect(shiftWeek({ weekNumber: 39, year: 2026 }, 0)).toEqual({ weekNumber: 39, year: 2026 });
  });

  it('weekDays devuelve de lunes a domingo', () => {
    expect(weekDays(new Date(2026, 8, 23))).toEqual(['2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24', '2026-09-25', '2026-09-26', '2026-09-27']);
    expect(weekDays(new Date(2026, 8, 27))[0]).toBe('2026-09-21');
  });
});
