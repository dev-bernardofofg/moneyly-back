import { findCardIds } from '@modules/account';
import { flowTotals } from '../helpers/flow-totals';
import { computeSpendingStats } from '../helpers/spending-stats';
import { transactionRepository } from '../repositories/transaction.repository';

export const getTransactionSummaryUseCase = async (userId: string) => {
  const allTxns = await transactionRepository.findAllByUserId(userId);

  const cardIds = await findCardIds(userId);
  const { income: realIncome, expense: totalExpense } = flowTotals(allTxns, cardIds);
  const byCategory: Record<string, number> = {};

  for (const tx of allTxns) {
    byCategory[tx.category.id] = (byCategory[tx.category.id] || 0) + Number(tx.amount);
  }

  const balance = realIncome - totalExpense;
  const { percentUsed, alert } = computeSpendingStats(
    totalExpense,
    realIncome,
    'Você já usou mais de 80% das suas entradas!'
  );

  return {
    totalIncome: realIncome,
    totalExpenses: totalExpense,
    balance,
    percentUsed,
    byCategory,
    alert,
  };
};
