import { SPENDING_ALERT_PERCENT } from '@core/helpers/percent.constants';
import { format } from 'date-fns';
import { findCardIds } from '@modules/account';
import { flowTotals } from '../helpers/flow-totals';
import { computeSpendingStats } from '../helpers/spending-stats';
import { transactionRepository } from '../repositories/transaction.repository';
import type { MonthlySummaryEntry, TransactionFilters } from '../transaction.types';

export const getMonthlySummaryUseCase = async (
  userId: string,
  filters: Pick<TransactionFilters, 'startDate' | 'endDate'>
) => {
  const txns = await transactionRepository.findByUserId(userId, filters);
  const cardIds = await findCardIds(userId);
  const byMonth = new Map<string, typeof txns>();
  for (const tx of txns) {
    const monthKey = format(new Date(tx.date), 'yyyy-MM');
    const rows = byMonth.get(monthKey);
    if (rows) rows.push(tx);
    else byMonth.set(monthKey, [tx]);
  }

  const summary: Record<string, MonthlySummaryEntry> = {};
  for (const [monthKey, rows] of byMonth) {
    const { income, expense } = flowTotals(rows, cardIds);
    summary[monthKey] = { income, expense, percentUsed: null, alert: null };
  }

  for (const monthData of Object.values(summary)) {
    const stats = computeSpendingStats(
      monthData.expense,
      monthData.income,
      `Você já usou mais de ${SPENDING_ALERT_PERCENT}% das entradas do mês!`
    );
    monthData.percentUsed = stats.percentUsed;
    monthData.alert = stats.alert;
  }

  return Object.entries(summary).map(([month, data]) => ({ month, ...data }));
};
