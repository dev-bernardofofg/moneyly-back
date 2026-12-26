import { daysBetween, spMidnight, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import { billCycleIn } from '@modules/account';
import { lastDayOf } from '@modules/financial-period';
import type { IAccountFlowRow } from '@modules/transaction';
import type {
  ISamePoint,
  ISamePointAccount,
  ISamePointAnchors,
  ISamePointAnchorsInput,
  ISamePointCoverage,
  ISamePointCuts,
  ISamePointCutsInput,
} from '../overview.types';
import { deltaOf } from './comparative-insights';
import { nextDay } from './free-balance-dates';
import { toFlow } from './period-insights';

// Sem os dois dias não há fatura: o lançamento conta pela própria data, como nas outras contas.
const hasBillCycle = ({ type, closingDay, dueDay }: ISamePointAccount) =>
  type === 'credit_card' && Boolean(closingDay) && Boolean(dueDay);

const anchorsOf = ({
  account,
  period,
  previous,
}: ISamePointAnchorsInput): ISamePointAnchors | null => {
  if (!hasBillCycle(account)) return { current: period.startDate, previous: previous.startDate };
  // Cartão conta por fatura: parcela antiga mantém a data da compra e passaria em qualquer corte.
  const current = billCycleIn(account, period);
  const before = billCycleIn(account, previous);
  if (!current || !before) return null;
  return { current: current.startDate, previous: before.startDate };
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
    const anchors = anchorsOf({ account, period, previous: previousPeriod });
    if (!anchors) return [];
    let through = limit;
    const { dataThrough } = account;
    if (dataThrough && spMidnight(dataThrough) < limit) through = spMidnight(dataThrough);
    // Sem nada do ciclo atual, o cartão sai dos dois lados.
    if (hasBillCycle(account) && dataThrough && through <= anchors.current) return [];
    return [{ accountId: account.id, through, anchors }];
  });
  const hasCoverage = covered.some(({ through }) => through >= period.startDate);
  if (!hasCoverage) return null;

  return {
    start: period.startDate,
    throughByAccount: new Map(covered.map(({ accountId, through }) => [accountId, through])),
    current: covered.map(({ accountId, through }) => ({ accountId, before: nextDay(through) })),
    // Deslocamento negativo vale: compra no cartão datada antes do início é do período.
    // Sem teto no fim do período anterior: a soma já filtra por periodId.
    previous: covered.map(({ accountId, through, anchors }) => {
      const { year, month, day } = spParts(anchors.previous);
      const days = daysBetween(anchors.current, through) + 1;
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
