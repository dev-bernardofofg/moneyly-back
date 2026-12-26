import { NotFoundError } from '@core/errors';
import { parseTransactionDate } from '@core/helpers/dates';
import type { FinancialPeriod } from '@infra/db/schema.types';
import { accountRepository } from '@modules/account';
import { financialPeriodService, periodLabelOf } from '@modules/financial-period';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';
import { getPeriodProjectionUseCase } from '@modules/period-projection';
import { cardUnpostedByPeriod, transactionRepository } from '@modules/transaction';
import { buildPeriodInsights, toUnpostedTotals } from '../helpers/period-insights';
import { samePointCuts, toSamePoint } from '../helpers/same-point';
import { HISTORY_SIZE } from '../overview.constants';
import type { IInsightsOptions, ISamePoint } from '../overview.types';

const getSamePoint = async (
  userId: string,
  period: FinancialPeriod,
  previous?: FinancialPeriod,
  { skipSamePoint }: IInsightsOptions = {}
): Promise<ISamePoint | null> => {
  if (skipSamePoint || !previous) return null;
  // Todas, inclusive as removidas: os lançamentos delas continuam no período.
  const accounts = await accountRepository.findAllByUserId(userId);
  const cuts = samePointCuts({
    start: period.startDate,
    end: period.endDate,
    previousStart: previous.startDate,
    previousEnd: previous.endDate,
    today: parseTransactionDate(),
    accounts,
  });
  if (!cuts) return null;

  const [current, before] = await Promise.all([
    transactionRepository.sumFlowsInPeriodByCuts(userId, period.id, cuts.current),
    transactionRepository.sumFlowsInPeriodByCuts(userId, previous.id, cuts.previous),
  ]);
  return toSamePoint(cuts, current, before);
};

export const getFinancialInsightsUseCase = async (
  userId: string,
  periodId?: string,
  options?: IInsightsOptions
) => {
  const period = periodId
    ? await financialPeriodService.getPeriodById(periodId, userId)
    : await financialPeriodService.ensureCurrentPeriodExists(userId);
  if (!period) throw new NotFoundError('Período não encontrado');

  const start = new Date(period.startDate);
  // Por movimento, não por is_active: mudar os dias desativa os períodos e o histórico sumiria.
  const stored = await financialPeriodRepository.findAllByUserWithTransactionCount(userId, true);
  const candidates = stored.filter(
    (candidate) => candidate.id !== period.id && new Date(candidate.startDate) < start
  );
  // Fatura informada e não importada também é movimento: o período entra no histórico.
  const unposted = await cardUnpostedByPeriod(userId, [...candidates, period]);
  const earlier = candidates
    .filter((candidate) => candidate.transactionCount > 0 || unposted.get(candidate.id)!.length > 0)
    .reverse();
  const periods = [...earlier, period].slice(-HISTORY_SIZE).map((item) => ({
    id: item.id,
    startDate: new Date(item.startDate),
    endDate: new Date(item.endDate),
    label: periodLabelOf(item),
  }));

  // Em andamento: as contas recorrentes que ainda vão cair entram na previsão de gasto.
  const isOpen = Date.now() < new Date(period.endDate).getTime();
  const [totals, projection, samePoint] = await Promise.all([
    transactionRepository.sumByPeriodAndCategory(
      userId,
      periods.map((item) => item.id)
    ),
    isOpen ? getPeriodProjectionUseCase(userId, period.id) : null,
    // candidates vem do mais novo ao mais antigo: o primeiro é o anterior, com ou sem movimento.
    getSamePoint(userId, period, candidates[0], options),
  ]);

  let upcomingExpense = 0;
  if (projection) upcomingExpense = projection.projected.recurringExpense;

  const insights = buildPeriodInsights({
    periods,
    selectedId: period.id,
    totals: [...totals, ...toUnpostedTotals(periods, unposted)],
    upcomingExpense,
    isOpen,
  });
  return { ...insights, spending: { ...insights.spending, samePoint } };
};
