import { SPENDING_ALERT_PERCENT } from '@core/helpers/percent.constants';
import { sumAmounts } from '@core/helpers/amount';
import { findCardIds } from '@modules/account';
import { financialPeriodService } from '@modules/financial-period';
import { filterUnposted, isUnpostedCategory } from '../helpers/card-unposted';
import { flowTotals } from '../helpers/flow-totals';
import { computeSpendingStats } from '../helpers/spending-stats';
import { transactionRepository } from '../repositories/transaction.repository';
import type {
  CardUnpostedRow,
  TransactionFilters,
  TransactionWithCategory,
} from '../transaction.types';
import { cardUnposted } from './card-unposted.use-case';

// Sem lançamento não tem data: só entra com filtro de período, e nunca como entrada.
const unpostedOf = async (
  userId: string,
  filters: TransactionFilters
): Promise<CardUnpostedRow[]> => {
  if (!filters.periodId || filters.type === 'income') return [];
  const period = await financialPeriodService.getPeriodById(filters.periodId, userId);
  if (!period) return [];
  return filterUnposted(await cardUnposted(userId, period), filters);
};

export const getTransactionListUseCase = async (userId: string, filters: TransactionFilters) => {
  let postedRead: Promise<TransactionWithCategory[]> = Promise.resolve([]);
  if (!isUnpostedCategory(filters.category)) {
    postedRead = transactionRepository.findByUserId(userId, filters);
  }
  const [txns, cardIds, unposted] = await Promise.all([
    postedRead,
    findCardIds(userId),
    unpostedOf(userId, filters),
  ]);
  const { income: totalIncome, expense: totalExpense } = flowTotals(
    [...txns, ...unposted],
    cardIds
  );
  const { percentUsed, alert } = computeSpendingStats(
    totalExpense,
    totalIncome,
    `Você já usou mais de ${SPENDING_ALERT_PERCENT}% das entradas neste filtro!`
  );

  return {
    transactions: txns,
    unposted,
    cardUnposted: sumAmounts(unposted),
    totalExpense,
    totalIncome,
    percentUsed,
    alert,
  };
};
