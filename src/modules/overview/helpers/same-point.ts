import { daysBetween, spMidnight, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import { billCycleIn } from '@modules/account';
import { lastDayOf } from '@modules/financial-period';
import type { IAccountFlowRow } from '@modules/transaction';
import type {
  ISamePoint,
  ISamePointAccount,
  ISamePointCoverage,
  ISamePointCuts,
  ISamePointCutsInput,
  ISamePointRanges,
  ISamePointRangesInput,
} from '../overview.types';
import { deltaOf } from './comparative-insights';
import { nextDay } from './free-balance-dates';
import { toFlow } from './period-insights';

// Sem os dois dias não há fatura: o lançamento conta pela própria data, como nas outras contas.
const hasBillCycle = ({ type, closingDay, dueDay }: ISamePointAccount) =>
  type === 'credit_card' && Boolean(closingDay) && Boolean(dueDay);

const rangesOf = ({
  account,
  period,
  previous,
}: ISamePointRangesInput): ISamePointRanges | null => {
  if (!hasBillCycle(account)) return { current: period, previous };
  // Cartão conta por fatura: parcela antiga mantém a data da compra e passaria em qualquer corte.
  const current = billCycleIn(account, period);
  const before = billCycleIn(account, previous);
  if (!current || !before) return null;
  return { current, previous: before };
};

// Cada conta é cortada no próprio extrato: com um corte só, a fatura atrasada vira queda de gasto.
export const samePointCuts = ({
  start,
  end,
  previousStart,
  previousEnd,
  today,
  accounts,
}: ISamePointCutsInput): ISamePointCuts | null => {
  const period = { startDate: spMidnight(start), endDate: spMidnight(end) };
  const previousPeriod = {
    startDate: spMidnight(previousStart),
    endDate: spMidnight(previousEnd),
  };
  let limit = spMidnight(today);
  const lastDay = lastDayOf(end);
  if (lastDay < limit) limit = lastDay;

  const covered = accounts.flatMap((account) => {
    const ranges = rangesOf({ account, period, previous: previousPeriod });
    if (!ranges) return [];
    let through = limit;
    const { dataThrough } = account;
    if (dataThrough && spMidnight(dataThrough) < limit) through = spMidnight(dataThrough);
    // Sem nada do ciclo atual, o cartão sai dos dois lados.
    if (hasBillCycle(account) && dataThrough && through <= ranges.current.startDate) return [];
    return [{ accountId: account.id, through, ranges }];
  });
  const hasCoverage = covered.some(({ through }) => through >= period.startDate);
  if (!hasCoverage) return null;

  return {
    start: period.startDate,
    throughByAccount: new Map(covered.map(({ accountId, through }) => [accountId, through])),
    current: covered.map(({ accountId, through }) => ({ accountId, before: nextDay(through) })),
    previous: covered.map(({ accountId, through, ranges }) => {
      // Lado atual completo leva o anterior inteiro: pelo número de dias, o mês mais longo perderia
      // o fim e pareceria gasto maior.
      if (nextDay(through) >= ranges.current.endDate)
        return { accountId, before: ranges.previous.endDate };
      // Deslocamento negativo vale em conta sem fatura: salário adiantado é do período seguinte.
      const { year, month, day } = spParts(ranges.previous.startDate);
      const days = daysBetween(ranges.current.startDate, through) + 1;
      return { accountId, before: spMidnightPlusDays(year, month, day, days) };
    }),
  };
};

export const toSamePoint = (
  { start, throughByAccount }: ISamePointCoverage,
  current: IAccountFlowRow[],
  previous: IAccountFlowRow[]
): ISamePoint | null => {
  if (current.length === 0 || previous.length === 0) return null;
  // Só conta com lançamento na comparação a data: conta parada em hoje mostraria um dia sem dado.
  const through = [...current, ...previous]
    .map(({ accountId }) => throughByAccount.get(accountId)!)
    .reduce((latest, date) => (date > latest ? date : latest));
  if (through < start) return null;
  const own = toFlow(current);
  const before = toFlow(previous);
  return {
    through: through.toISOString(),
    incomeDeltaPct: deltaOf(own.income, before.income),
    expenseDeltaPct: deltaOf(own.expense, before.expense),
  };
};
