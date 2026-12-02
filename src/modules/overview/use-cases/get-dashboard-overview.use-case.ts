import type { TransactionWithCategory } from '@modules/transaction';
import {
  calculatePeriodChartData,
  calculateStats,
  getRecentTransactions,
} from '../helpers/overview-handlers';

export const getDashboardOverviewUseCase = async (
  periodTransactions: TransactionWithCategory[]
) => {
  const stats = calculateStats(periodTransactions);
  const chart = calculatePeriodChartData(periodTransactions);
  const recentTransactions = getRecentTransactions(periodTransactions);

  return { stats, chart, recentTransactions };
};
