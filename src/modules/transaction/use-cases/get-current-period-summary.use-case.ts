import { format } from 'date-fns';
import { NotFoundError } from '@core/errors';
import { findCardIds } from '@modules/account';
import { getCurrentFinancialPeriod } from '@modules/financial-period';
import { userRepository } from '@modules/user';
import {
  DEFAULT_FINANCIAL_DAY_END,
  DEFAULT_FINANCIAL_DAY_START,
} from '@modules/user/user.constants';
import { flowTotals } from '../helpers/flow-totals';
import { computeSpendingStats } from '../helpers/spending-stats';
import { transactionRepository } from '../repositories/transaction.repository';

export const getCurrentPeriodSummaryUseCase = async (userId: string) => {
  const user = await userRepository.findById(userId);
  if (!user) throw new NotFoundError('Usuário não encontrado');

  let financialDayStart = DEFAULT_FINANCIAL_DAY_START;
  if (user.financialDayStart != null) financialDayStart = user.financialDayStart;
  let financialDayEnd = DEFAULT_FINANCIAL_DAY_END;
  if (user.financialDayEnd != null) financialDayEnd = user.financialDayEnd;
  const currentPeriod = getCurrentFinancialPeriod(financialDayStart, financialDayEnd);

  const txns = await transactionRepository.findByUserId(userId, {
    startDate: currentPeriod.startDate,
    endDate: currentPeriod.endDate,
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
      description: `Período financeiro: ${format(currentPeriod.startDate, 'dd/MM/yyyy')} a ${format(currentPeriod.endDate, 'dd/MM/yyyy')}`,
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
