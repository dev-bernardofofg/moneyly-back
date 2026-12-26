import { DAY_MS } from '@core/helpers/dates.constants';
import { spMidnightPlusDays, spParts } from '@core/helpers/dates';
import { lastDayOf, type PeriodRange } from '@modules/financial-period';
import { SNAPSHOT_TOLERANCE_DAYS } from '../overview.constants';
import type { IDayWindow } from '../overview.types';

export const previousEquivalentDay = (
  current: PeriodRange,
  previous: PeriodRange,
  today: Date
): IDayWindow => {
  const elapsed = Math.round((today.getTime() - current.startDate.getTime()) / DAY_MS);
  const start = spParts(previous.startDate);
  let to = spMidnightPlusDays(start.year, start.month, start.day, elapsed);
  // Período anterior mais curto que o deslocamento: vale o último dia dele.
  const lastDay = lastDayOf(previous.endDate);
  if (to > lastDay) to = lastDay;

  const end = spParts(to);
  let from = spMidnightPlusDays(end.year, end.month, end.day, -SNAPSHOT_TOLERANCE_DAYS);
  if (from < previous.startDate) from = previous.startDate;
  return { from, to };
};
