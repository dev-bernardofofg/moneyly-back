import { DAY_MS } from '@core/helpers/dates.constants';
import { spMidnight, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { lastDayOf } from '@modules/financial-period';
import type { IFlowRow } from '@modules/transaction';
import type { ICutoffInput, ISamePoint, ISamePointCutoff } from '../overview.types';
import { deltaOf } from './comparative-insights';
import { nextDay } from './free-balance-dates';
import { toFlow } from './period-insights';

// Diferente de checkingCoverage: o saldo inicial não é extrato e sem dataThrough não vale hoje.
export const lastImportedDay = (accounts: Pick<Account, 'type' | 'dataThrough'>[]): Date | null => {
  const dates = accounts.flatMap(({ type, dataThrough }) => {
    if (type !== 'checking' || !dataThrough) return [];
    return [dataThrough.getTime()];
  });
  if (dates.length === 0) return null;
  return new Date(Math.max(...dates));
};

export const samePointCutoff = ({
  start,
  end,
  previousStart,
  today,
  coveredThrough,
}: ICutoffInput): ISamePointCutoff | null => {
  const first = spMidnight(start);
  let through = spMidnight(today);
  const lastDay = lastDayOf(end);
  if (lastDay < through) through = lastDay;
  if (coveredThrough) {
    const covered = spMidnight(coveredThrough);
    if (covered < through) through = covered;
  }
  if (through < first) return null;

  const elapsed = Math.round((through.getTime() - first.getTime()) / DAY_MS);
  const previous = spParts(previousStart);
  return {
    through,
    before: nextDay(through),
    // Sem teto no fim do período anterior: a soma já filtra por periodId.
    previousBefore: spMidnightPlusDays(previous.year, previous.month, previous.day, elapsed + 1),
  };
};

export const toSamePoint = (
  through: Date,
  current: IFlowRow[],
  previous: IFlowRow[]
): ISamePoint | null => {
  if (current.length === 0 || previous.length === 0) return null;
  const own = toFlow(current);
  const before = toFlow(previous);
  return {
    through: through.toISOString(),
    incomeDeltaPct: deltaOf(own.income, before.income),
    expenseDeltaPct: deltaOf(own.expense, before.expense),
  };
};
