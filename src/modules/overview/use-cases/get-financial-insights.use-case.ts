import { NotFoundError } from '@core/errors';
import { parseTransactionDate } from '@core/helpers/dates';
import type { FinancialPeriod } from '@infra/db/schema.types';
import { accountRepository } from '@modules/account';
import { financialPeriodService, periodLabelOf } from '@modules/financial-period';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';
import { getPeriodProjectionUseCase } from '@modules/period-projection';
import { cardUnpostedByPeriod, transactionRepository } from '@modules/transaction';
import { isPartialStart, lateStatementThrough } from '../helpers/comparable-periods';
import { averagePeriods, insightsWindow } from '../helpers/insights-window';
import { buildPeriodInsights, toUnpostedTotals } from '../helpers/period-insights';
import { samePointCuts, toSamePoint } from '../helpers/same-point';
import type {
  IInsightPeriods,
  IInsightPeriodsInput,
  IInsightsOptions,
  IPeriodStatus,
  IPeriodStatusInput,
  ISamePoint,
  ISamePointRequest,
} from '../overview.types';

// Uma leitura por regra para todos os períodos: nada de consulta dentro do laço.
const getPeriodStatuses = async ({
  userId,
  periods,
  oldest,
  accounts,
}: IPeriodStatusInput): Promise<Map<string, IPeriodStatus>> => {
  const now = Date.now();
  const isOpen = ({ endDate }: FinancialPeriod) => now < endDate.getTime();
  const closedIds = periods.filter((period) => !isOpen(period)).map(({ id }) => id);
  const [firstExpense, used] = await Promise.all([
    oldest ? transactionRepository.findFirstCheckingExpenseDate(userId, oldest.id) : null,
    transactionRepository.findUsedAccounts(userId, closedIds),
  ]);

  return new Map(
    periods.map((period) => {
      const open = isOpen(period);
      let dataThrough: Date | null = null;
      // Só período fechado: no aberto toda conta pareceria atrasada.
      if (!open) {
        const rows = used.filter((row) => row.periodId === period.id);
        const usedAccountIds = new Set(rows.map((row) => row.accountId));
        dataThrough = lateStatementThrough({ period, accounts, usedAccountIds });
      }
      const partial = period.id === oldest?.id && isPartialStart(period.startDate, firstExpense);
      const comparable = !open && !partial && dataThrough === null;
      return [period.id, { comparable, dataThrough, isOpen: open }];
    })
  );
};

const getUpcomingExpenses = async (
  userId: string,
  periodIds: string[]
): Promise<Map<string, number>> => {
  const projections = await Promise.all(
    periodIds.map((id) => getPeriodProjectionUseCase(userId, id))
  );
  return new Map(
    projections.map(({ projected }, index) => [periodIds[index]!, projected.recurringExpense])
  );
};

const getSamePoint = async ({
  userId,
  period,
  previous,
  accounts,
}: ISamePointRequest): Promise<ISamePoint | null> => {
  if (!previous) return null;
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

// Quais períodos entram no histórico e na média, e contra qual vale o mesmo ponto.
const selectInsightPeriods = async ({
  userId,
  period,
  current,
}: IInsightPeriodsInput): Promise<IInsightPeriods> => {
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
  const [unposted, accounts] = await Promise.all([
    cardUnpostedByPeriod(userId, candidates),
    // Todas, inclusive as removidas: os lançamentos delas continuam no período.
    accountRepository.findAllByUserId(userId),
  ]);
  const used = new Set(stored.filter((item) => item.transactionCount > 0).map((item) => item.id));
  const always = new Set([period.id, current.id]);
  const hasMovement = ({ id }: FinancialPeriod) => used.has(id) || unposted.get(id)!.length > 0;
  const listed = candidates.filter((item) => always.has(item.id) || hasMovement(item));
  // Do mais novo ao mais antigo: o primeiro é o anterior, com ou sem movimento.
  const previous = stored.find((item) => item.startDate < period.startDate);
  const evaluated = [...listed];
  if (previous && !listed.some((item) => item.id === previous.id)) evaluated.push(previous);
  const statuses = await getPeriodStatuses({
    userId,
    periods: evaluated,
    oldest: listed.find(hasMovement),
    accounts,
  });

  const ids = listed.map((item) => item.id);
  const windowIds = new Set(insightsWindow(ids, period.id));
  const comparableIds = new Set(ids.filter((id) => statuses.get(id)!.comparable));
  const averageIds = averagePeriods(ids, period.id, comparableIds);
  const fetchedIds = [...new Set([...windowIds, ...averageIds])];
  const periods = listed
    .filter((item) => windowIds.has(item.id))
    .map((item) => ({
      id: item.id,
      startDate: item.startDate,
      endDate: item.endDate,
      label: periodLabelOf(item),
      ...statuses.get(item.id)!,
    }));
  // O mesmo ponto só vale contra um anterior que também vale para a média.
  let comparablePrevious: FinancialPeriod | undefined;
  if (previous && statuses.get(previous.id)!.comparable) comparablePrevious = previous;

  const { isOpen } = statuses.get(period.id)!;
  return {
    periods,
    averageIds,
    fetchedIds,
    unposted,
    accounts,
    previous: comparablePrevious,
    isOpen,
  };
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

  const { periods, averageIds, fetchedIds, unposted, accounts, previous, isOpen } =
    await selectInsightPeriods({ userId, period, current });
  let samePointPrevious: FinancialPeriod | undefined;
  if (!options?.skipSamePoint) samePointPrevious = previous;

  // As contas recorrentes que ainda vão cair entram na previsão do período atual e na do escolhido
  // em aberto, que pode ser futuro.
  const forecastIds = new Set<string>();
  // Pelo id: um período antigo sobreposto também pode constar como aberto.
  if (periods.some((item) => item.id === current.id)) forecastIds.add(current.id);
  if (isOpen) forecastIds.add(period.id);
  const [totals, upcoming, samePoint] = await Promise.all([
    transactionRepository.sumByPeriodAndCategory(userId, fetchedIds),
    getUpcomingExpenses(userId, [...forecastIds]),
    getSamePoint({ userId, period, previous: samePointPrevious, accounts }),
  ]);

  const insights = buildPeriodInsights({
    periods,
    averageIds,
    selectedId: period.id,
    totals,
    unposted: toUnpostedTotals(fetchedIds, unposted),
    upcoming,
    isOpen,
  });
  return { ...insights, spending: { ...insights.spending, samePoint } };
};
