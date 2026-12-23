import { PERCENT_BASE } from '@core/helpers/percent.constants';
import { findCardIds } from '@modules/account';
import { flowTotals } from '@modules/transaction/helpers/flow-totals';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { cardUnposted } from '@modules/transaction/use-cases/card-unposted.use-case';
import { financialPeriodService } from '@modules/financial-period';
import { requireUser } from '@modules/user';
import type { BudgetPercentageStatus } from '../budget.types';
import { getBudgetStatus } from '../helpers/budget-status';
import { budgetRepository } from '../repositories/budget.repository';

export const getBudgetProgressByCategoryUseCase = async (
  userId: string,
  categoryId: string
): Promise<BudgetPercentageStatus> => {
  await requireUser(userId);

  const [currentPeriod, budget] = await Promise.all([
    financialPeriodService.ensureCurrentPeriodExists(userId),
    budgetRepository.findByUserIdAndCategoryId(userId, categoryId),
  ]);

  if (!budget) {
    return { percentage: 0, status: 'safe' };
  }

  const [posted, unposted, cardIds] = await Promise.all([
    transactionRepository.findByPeriodId(userId, currentPeriod.id),
    cardUnposted(userId, currentPeriod),
    findCardIds(userId),
  ]);
  const transactions = [...posted, ...unposted];

  const { expense: categoryExpenses } = flowTotals(
    transactions.filter((tx) => tx.category.id === categoryId),
    cardIds
  );

  const percentage = Math.min(
    (categoryExpenses / Number(budget.monthlyLimit)) * PERCENT_BASE,
    PERCENT_BASE
  );

  return {
    percentage,
    status: getBudgetStatus(percentage),
  };
};
