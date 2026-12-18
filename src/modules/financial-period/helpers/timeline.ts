import { lastDayOfMonth, spMidnightOf, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import type {
  ExtensionPlan,
  OpenRange,
  PeriodChoice,
  PeriodRange,
  TimelinePeriod,
} from '../financial-period.types';

export function containing<T extends PeriodRange>(periods: T[], date: Date): T | null {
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

export function nextDay(date: Date): Date {
  const { year, month, day } = spParts(date);
  return spMidnightPlusDays(year, month, day, 1);
}

export function isOverdue(expectedEnd: Date | null, today: Date): boolean {
  if (!expectedEnd) return false;
  return effectiveEnd(expectedEnd, today).getTime() !== expectedEnd.getTime();
}

/**
 * Futuros de mês em mês a partir da data prevista do aberto, como `rangesToCover` os cria: o
 * primeiro começa no fim do aberto. Gera `count` períodos e mais os que faltarem até `coverUntil`.
 */
export function projectFutures(open: OpenRange, count: number, coverUntil: Date): PeriodRange[] {
  const day = anchorDayOf(open.expectedEnd, open.startDate);
  const ranges: PeriodRange[] = [];
  let boundary = open.expectedEnd;
  let covered = open.endDate;
  while (ranges.length < count || covered < coverUntil) {
    const endDate = shiftMonth(boundary, 1, day);
    if (endDate > open.endDate) {
      let startDate = boundary;
      if (startDate < open.endDate) startDate = open.endDate;
      ranges.push({ startDate, endDate });
      covered = endDate;
    }
    boundary = endDate;
  }
  return ranges;
}

const isOpen = (period: PeriodChoice) => period.expectedEnd != null;

export function openOf<T extends PeriodChoice>(periods: T[]): T | null {
  const open = periods.find(isOpen);
  if (!open) return null;
  return open;
}

// Antes do script podem sobrar períodos sobrepostos: vale o aberto, depois o ativo, depois o mais novo.
export function pickContaining<T extends PeriodChoice>(periods: T[], date: Date): T | null {
  const found = periods.filter((period) => containing([period], date));
  if (found.length === 0) return null;
  return found.reduce((best, period) => {
    if (isOpen(best) !== isOpen(period)) return isOpen(best) ? best : period;
    if (Boolean(best.isActive) !== Boolean(period.isActive)) return best.isActive ? best : period;
    return period.startDate > best.startDate ? period : best;
  });
}

// Estendido, o aberto termina amanhã: a projeção segue o dia da data prevista.
function projectionBase(period: TimelinePeriod): PeriodRange {
  if (!period.expectedEnd) return period;
  return { startDate: period.startDate, endDate: period.expectedEnd };
}

/** Períodos que faltam para a data caber, sem buraco e sem passar do início do seguinte. */
export function rangesToCover(periods: TimelinePeriod[], date: Date): PeriodRange[] {
  if (periods.length === 0) return [];
  const first = periods.reduce((a, b) => (b.startDate < a.startDate ? b : a));
  if (date < first.startDate) return missingPeriods([first], date);

  const previous = periods
    .filter((period) => period.endDate <= date)
    .reduce((a, b) => (b.endDate > a.endDate ? b : a));
  const following = periods.filter((period) => period.startDate > date);
  let limit: Date | null = null;
  if (following.length > 0) {
    limit = following.reduce((a, b) => (b.startDate < a.startDate ? b : a)).startDate;
  }

  return missingPeriods([projectionBase(previous)], date)
    .filter(({ endDate }) => endDate > previous.endDate)
    .map(({ startDate, endDate }) => {
      const range: PeriodRange = { startDate, endDate };
      if (startDate < previous.endDate) range.startDate = previous.endDate;
      if (limit && endDate > limit) range.endDate = limit;
      return range;
    });
}

/** Aberto com a data prevista vencida: o fim vai para amanhã e os futuros alcançados recuam. */
export function planExtension(periods: TimelinePeriod[], today: Date): ExtensionPlan | null {
  const open = periods.find(isOpen);
  if (!open) return null;
  const endDate = effectiveEnd(open.expectedEnd!, today);
  if (endDate <= open.endDate) return null;

  const reached = periods.filter(
    (period) => period.startDate >= open.endDate && period.startDate < endDate
  );
  return {
    open: { id: open.id, startDate: open.startDate, endDate },
    absorbedIds: reached.filter((period) => period.endDate <= endDate).map(({ id }) => id),
    clipped: reached
      .filter((period) => period.endDate > endDate)
      .map(({ id, endDate: end }) => ({ id, startDate: endDate, endDate: end })),
  };
}

/** O período e os anteriores a ele, do mais novo ao mais antigo; mês sem período entra calculado. */
export function periodsBefore(
  periods: TimelinePeriod[],
  from: PeriodRange,
  count: number
): PeriodRange[] {
  const result: PeriodRange[] = [from];
  let current = from;
  while (result.length < count) {
    const day = lastDayOf(current.startDate);
    let previous: PeriodRange | null = pickContaining(periods, day);
    if (!previous) previous = missingPeriods([current], day)[0]!;
    result.push(previous);
    current = previous;
  }
  return result;
}
