import { NotFoundError } from '@core/errors';
import { parseTransactionDate } from '@core/helpers/dates';
import type { FinancialPeriod } from '@infra/db/schema.types';
import { accountRepository } from '@modules/account';
import { financialPeriodService, periodLabelOf } from '@modules/financial-period';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';
import { getPeriodProjectionUseCase } from '@modules/period-projection';
import { cardUnpostedByPeriod, transactionRepository } from '@modules/transaction';
import { averagePeriods, insightsWindow } from '../helpers/insights-window';
import { buildPeriodInsights, toUnpostedTotals } from '../helpers/period-insights';
import { samePointCuts, toSamePoint } from '../helpers/same-point';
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
  const current = await financialPeriodService.ensureCurrentPeriodExists(userId);
  let period: FinancialPeriod | undefined = current;
  if (periodId) period = await financialPeriodService.getPeriodById(periodId, userId);
  if (!period) throw new NotFoundError('Período não encontrado');

  // Por movimento, não por is_active: mudar os dias desativa os períodos e o histórico sumiria.
  const stored = await financialPeriodRepository.findAllByUserWithTransactionCount(userId, true);
  const today = parseTransactionDate();
  const byId = new Map<string, FinancialPeriod>();
  for (const item of stored) if (item.startDate <= today) byId.set(item.id, item);
  byId.set(period.id, period);
  byId.set(current.id, current);
  const candidates = [...byId.values()].sort(
    (a, b) => a.startDate.getTime() - b.startDate.getTime()
  );
  // Fatura informada e não importada também é movimento: o período entra no histórico.
  const unposted = await cardUnpostedByPeriod(userId, candidates);
  const used = new Set(stored.filter((item) => item.transactionCount > 0).map((item) => item.id));
  const always = new Set([period.id, current.id]);
  const listed = candidates.filter(
    ({ id }) => always.has(id) || used.has(id) || unposted.get(id)!.length > 0
  );

  const ids = listed.map((item) => item.id);
  const windowIds = new Set(insightsWindow(ids, period.id));
  const averageIds = averagePeriods(ids, period.id, new Set(ids));
  const fetchedIds = [...new Set([...windowIds, ...averageIds])];
  const periods = listed
    .filter((item) => windowIds.has(item.id))
    .map((item) => ({
      id: item.id,
      startDate: item.startDate,
      endDate: item.endDate,
      label: periodLabelOf(item),
    }));
  // Do mais novo ao mais antigo: o primeiro é o anterior, com ou sem movimento.
  const previous = stored.find((item) => item.startDate < period.startDate);

  // Em andamento: as contas recorrentes que ainda vão cair entram na previsão de gasto.
  const isOpen = Date.now() < period.endDate.getTime();
  const [totals, projection, samePoint] = await Promise.all([
    transactionRepository.sumByPeriodAndCategory(userId, fetchedIds),
    isOpen ? getPeriodProjectionUseCase(userId, period.id) : null,
    getSamePoint(userId, period, previous, options),
  ]);

  let upcomingExpense = 0;
  if (projection) upcomingExpense = projection.projected.recurringExpense;

  const insights = buildPeriodInsights({
    periods,
    averageIds,
    selectedId: period.id,
    totals,
    unposted: toUnpostedTotals(
      fetchedIds.map((id) => ({ id })),
      unposted
    ),
    upcomingExpense,
    isOpen,
  });
  return { ...insights, spending: { ...insights.spending, samePoint } };
};
