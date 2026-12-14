import { findCardIds } from '@modules/account';
import type { TransactionWithCategory } from '@modules/transaction';
import {
  calculatePeriodChartData,
  calculateStats,
  getRecentTransactions,
} from '../helpers/overview-handlers';

export const getDashboardOverviewUseCase = async (
  userId: string,
  periodTransactions: TransactionWithCategory[]
) => {
  const cardIds = await findCardIds(userId);
  const stats = calculateStats(periodTransactions, cardIds);
  const chart = calculatePeriodChartData(periodTransactions, cardIds);
  const recentTransactions = getRecentTransactions(periodTransactions);

  return { stats, chart, recentTransactions };
};
