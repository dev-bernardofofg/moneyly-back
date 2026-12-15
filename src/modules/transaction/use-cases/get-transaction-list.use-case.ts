import { findCardIds } from '@modules/account';
import { flowTotals } from '../helpers/flow-totals';
import { computeSpendingStats } from '../helpers/spending-stats';
import { transactionRepository } from '../repositories/transaction.repository';
import type { TransactionFilters } from '../transaction.types';

export const getTransactionListUseCase = async (userId: string, filters: TransactionFilters) => {
  const txns = await transactionRepository.findByUserId(userId, filters);
  const cardIds = await findCardIds(userId);
  const { income: totalIncome, expense: totalExpense } = flowTotals(txns, cardIds);
  const { percentUsed, alert } = computeSpendingStats(
    totalExpense,
    totalIncome,
    'Você já usou mais de 80% das entradas neste filtro!'
  );

  return { transactions: txns, totalExpense, totalIncome, percentUsed, alert };
};
