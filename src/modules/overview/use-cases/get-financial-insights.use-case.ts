import { NotFoundError } from '@core/errors';
import { financialPeriodService, formatPeriodLabel } from '@modules/financial-period';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { cardUnpostedByPeriod } from '@modules/transaction/use-cases/card-unposted.use-case';
import { buildPeriodInsights, toUnpostedTotals } from '../helpers/period-insights';
import { HISTORY_SIZE } from '../overview.constants';
import { getPeriodProjectionUseCase } from './get-period-projection.use-case';

export const getFinancialInsightsUseCase = async (userId: string, periodId?: string) => {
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
    label: formatPeriodLabel(new Date(item.startDate), new Date(item.endDate)),
  }));

  // Em andamento: as contas recorrentes que ainda vão cair entram na previsão de gasto.
  const isOpen = Date.now() <= new Date(period.endDate).getTime();
  const [totals, projection] = await Promise.all([
    transactionRepository.sumByPeriodAndCategory(
      userId,
      periods.map((item) => item.id)
    ),
    isOpen ? getPeriodProjectionUseCase(userId, period.id) : null,
  ]);

  let upcomingExpense = 0;
  if (projection) upcomingExpense = projection.projected.recurringExpense;

  return buildPeriodInsights({
    periods,
    selectedId: period.id,
    totals: [...totals, ...toUnpostedTotals(periods, unposted)],
    upcomingExpense,
    isOpen,
  });
};
