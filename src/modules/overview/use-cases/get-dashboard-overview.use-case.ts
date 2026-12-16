import { findCardIds } from '@modules/account';
import type { TransactionWithCategory } from '@modules/transaction';
import type { CardUnpostedRow, UnpostedPeriod } from '@modules/transaction/transaction.types';
import { cardUnposted } from '@modules/transaction/use-cases/card-unposted.use-case';
import {
  calculatePeriodChartData,
  calculateStats,
  getRecentTransactions,
} from '../helpers/overview-handlers';

export const getDashboardOverviewUseCase = async (
  userId: string,
  periodTransactions: TransactionWithCategory[],
  period?: UnpostedPeriod
) => {
  let unpostedRead: Promise<CardUnpostedRow[]> = Promise.resolve([]);
  if (period) unpostedRead = cardUnposted(userId, period);
  const [unposted, cardIds] = await Promise.all([unpostedRead, findCardIds(userId)]);
  const flows = [...periodTransactions, ...unposted];
  const stats = calculateStats(flows, cardIds);
  const chart = calculatePeriodChartData(flows, cardIds);
  const recentTransactions = getRecentTransactions(periodTransactions);

  return { stats, chart, recentTransactions };
};
