import { lastDayOfMonth, spMidnightOf, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import type { PeriodRange } from '../financial-period.types';

export function containing(periods: PeriodRange[], date: Date): PeriodRange | null {
  const found = periods.find((period) => period.startDate <= date && date < period.endDate);
  if (!found) return null;
  return found;
}

function anchorDayOf(boundary: Date, otherBoundary: Date): number {
  const { year, month, day } = spParts(boundary);
  // Limite no último dia de um mês curto pode ser um 31 clampado: o outro ainda guarda o dia original
  if (day === lastDayOfMonth(year, month)) return Math.max(day, spParts(otherBoundary).day);
  return day;
}

function shiftMonth(boundary: Date, months: number, anchorDay: number): Date {
  const { year, month } = spParts(boundary);
  return spMidnightOf(year, month + months, anchorDay);
}

export function missingPeriods(periods: PeriodRange[], date: Date): PeriodRange[] {
  if (periods.length === 0) return [];

  const first = periods.reduce((a, b) => (b.startDate < a.startDate ? b : a));
  const last = periods.reduce((a, b) => (b.endDate > a.endDate ? b : a));
  const created: PeriodRange[] = [];

  let startDate = last.endDate;
  const forwardDay = anchorDayOf(last.endDate, last.startDate);
  while (date >= startDate) {
    const endDate = shiftMonth(startDate, 1, forwardDay);
    created.push({ startDate, endDate });
    startDate = endDate;
  }

  let endDate = first.startDate;
  const backwardDay = anchorDayOf(first.startDate, first.endDate);
  while (date < endDate) {
    const previousStart = shiftMonth(endDate, -1, backwardDay);
    created.unshift({ startDate: previousStart, endDate });
    endDate = previousStart;
  }

  return created;
}

export function effectiveEnd(expectedEnd: Date, today: Date): Date {
  const { year, month, day } = spParts(today);
  const tomorrow = spMidnightPlusDays(year, month, day, 1);
  if (expectedEnd > tomorrow) return expectedEnd;
  return tomorrow;
}

export function lastDayOf(endDate: Date): Date {
  const { year, month, day } = spParts(endDate);
  return spMidnightPlusDays(year, month, day, -1);
}
