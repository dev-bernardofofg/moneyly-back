import { SPENDING_ALERT_PERCENT } from '@core/helpers/percent.constants';
import { findCardIds } from '@modules/account';
import { expenseByCategory } from '../helpers/expense-by-category';
import { flowTotals } from '../helpers/flow-totals';
import { computeSpendingStats } from '../helpers/spending-stats';
import { transactionRepository } from '../repositories/transaction.repository';

export const getTransactionSummaryUseCase = async (userId: string) => {
  const allTxns = await transactionRepository.findAllByUserId(userId);

  const cardIds = await findCardIds(userId);
  const { income: realIncome, expense: totalExpense } = flowTotals(allTxns, cardIds);
  const byCategory = expenseByCategory(allTxns, cardIds);

  const balance = realIncome - totalExpense;
  const { percentUsed, alert } = computeSpendingStats(
    totalExpense,
    realIncome,
    `Você já usou mais de ${SPENDING_ALERT_PERCENT}% das suas entradas!`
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
