import { daysBetween, spMidnight, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import { lastDayOf } from '@modules/financial-period';
import type { IFlowRow } from '@modules/transaction';
import type { ISamePoint, ISamePointCuts, ISamePointCutsInput } from '../overview.types';
import { deltaOf } from './comparative-insights';
import { nextDay } from './free-balance-dates';
import { toFlow } from './period-insights';

// Cada conta é cortada no próprio extrato: com um corte só, a fatura atrasada vira queda de gasto.
export const samePointCuts = ({
  start,
  end,
  previousStart,
  today,
  accounts,
}: ISamePointCutsInput): ISamePointCuts | null => {
  const first = spMidnight(start);
  let limit = spMidnight(today);
  const lastDay = lastDayOf(end);
  if (lastDay < limit) limit = lastDay;

  const covered = accounts.map(({ id, dataThrough }) => {
    let through = limit;
    if (dataThrough && spMidnight(dataThrough) < limit) through = spMidnight(dataThrough);
    return { accountId: id, through };
  });
  const [latest] = covered.map(({ through }) => through).sort((a, b) => b.getTime() - a.getTime());
  if (!latest || latest < first) return null;

  const previous = spParts(previousStart);
  return {
    through: latest,
    current: covered.map(({ accountId, through }) => ({ accountId, before: nextDay(through) })),
    // Deslocamento negativo vale: compra no cartão datada antes do início é do período.
    // Sem teto no fim do período anterior: a soma já filtra por periodId.
    previous: covered.map(({ accountId, through }) => ({
      accountId,
      before: spMidnightPlusDays(
        previous.year,
        previous.month,
        previous.day,
        daysBetween(first, through) + 1
      ),
    })),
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
