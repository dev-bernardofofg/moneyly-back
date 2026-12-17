import { formatBrazilianDate, spEndOfDay } from '@core/helpers/dates';
import { findCardIds } from '@modules/account';
import { financialPeriodService } from '@modules/financial-period';
import { lastDayOf } from '@modules/financial-period/helpers/timeline';
import { flowTotals } from '../helpers/flow-totals';
import { computeSpendingStats } from '../helpers/spending-stats';
import { transactionRepository } from '../repositories/transaction.repository';

export const getCurrentPeriodSummaryUseCase = async (userId: string) => {
  const currentPeriod = await financialPeriodService.ensureCurrentPeriodExists(userId);
  const lastDay = lastDayOf(currentPeriod.endDate);

  // O filtro de data é inclusivo: até o fim do último dia, não até o início do seguinte.
  const txns = await transactionRepository.findByUserId(userId, {
    startDate: currentPeriod.startDate,
    endDate: spEndOfDay(lastDay),
  });

  const cardIds = await findCardIds(userId);
  const { income: realIncome, expense: totalExpense } = flowTotals(txns, cardIds);
  const byCategory: Record<string, number> = {};

  for (const tx of txns) {
    byCategory[tx.category.id] = (byCategory[tx.category.id] || 0) + Number(tx.amount);
  }

  const balance = realIncome - totalExpense;
  const { percentUsed, alert } = computeSpendingStats(
    totalExpense,
    realIncome,
    'Você já usou mais de 80% das entradas do período atual!'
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
