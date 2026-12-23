import { SPENDING_ALERT_PERCENT } from '@core/helpers/percent.constants';
import { formatBrazilianDate } from '@core/helpers/dates';
import { findCardIds } from '@modules/account';
import { financialPeriodService } from '@modules/financial-period';
import { lastDayOf } from '@modules/financial-period/helpers/timeline';
import { expenseByCategory } from '../helpers/expense-by-category';
import { flowTotals } from '../helpers/flow-totals';
import { computeSpendingStats } from '../helpers/spending-stats';
import { transactionRepository } from '../repositories/transaction.repository';

export const getCurrentPeriodSummaryUseCase = async (userId: string) => {
  const currentPeriod = await financialPeriodService.ensureCurrentPeriodExists(userId);
  const lastDay = lastDayOf(currentPeriod.endDate);

  // Por periodId, não por data: compra no cartão conta no período em que a fatura fecha.
  const txns = await transactionRepository.findByPeriodId(userId, currentPeriod.id);

  const cardIds = await findCardIds(userId);
  const { income: realIncome, expense: totalExpense } = flowTotals(txns, cardIds);
  const byCategory = expenseByCategory(txns, cardIds);

  const balance = realIncome - totalExpense;
  const { percentUsed, alert } = computeSpendingStats(
    totalExpense,
    realIncome,
    `Você já usou mais de ${SPENDING_ALERT_PERCENT}% das entradas do período atual!`
  );

  return {
    currentPeriod: {
      startDate: currentPeriod.startDate,
      endDate: currentPeriod.endDate,
      description: `Período financeiro: ${formatBrazilianDate(currentPeriod.startDate)} a ${formatBrazilianDate(lastDay)}`,
    },
    totalIncome: realIncome,
    totalExpenses: totalExpense,
    balance,
    percentUsed,
    byCategory,
    alert,
    transactionsCount: txns.length,
  };
};
