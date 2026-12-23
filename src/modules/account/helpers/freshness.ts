import { DAY_MS } from '@core/helpers/dates.constants';
import { spMidnight, spMidnightOf, spParts } from '@core/helpers/dates';
import type { AccountFreshness } from '../account.types';

const FRESH_WINDOW_DAYS = 7;
const BILL_COVERAGE_LAG_DAYS = 1;

const daysBetween = (from: Date, to: Date) =>
  Math.round((spMidnight(to).getTime() - spMidnight(from).getTime()) / DAY_MS);

// Fatura sai uma vez por mês: o dado vale até a próxima fatura não coberta fechar e chegar (mais a janela).
// Cobertura no meio do ciclo não cobre a fatura que fecha logo depois.
export function accountFreshness(
  dataThrough: Date | null,
  today: Date,
  closingDay?: number | null
): AccountFreshness {
  if (!dataThrough) return 'empty';
  if (!closingDay) {
    return daysBetween(dataThrough, today) <= FRESH_WINDOW_DAYS ? 'fresh' : 'stale';
  }

  const { year, month } = spParts(dataThrough);
  let firstClosing = spMidnightOf(year, month, closingDay);
  if (firstClosing.getTime() < spMidnight(dataThrough).getTime()) {
    firstClosing = spMidnightOf(year, month + 1, closingDay);
  }
  let expectedClosing = firstClosing;
  if (daysBetween(dataThrough, firstClosing) <= BILL_COVERAGE_LAG_DAYS) {
    const { year: closingYear, month: closingMonth } = spParts(firstClosing);
    expectedClosing = spMidnightOf(closingYear, closingMonth + 1, closingDay);
  }
  return daysBetween(expectedClosing, today) <= FRESH_WINDOW_DAYS ? 'fresh' : 'stale';
}
