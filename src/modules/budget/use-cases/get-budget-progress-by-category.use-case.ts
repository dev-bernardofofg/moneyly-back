import { sumAmounts } from '@core/helpers/amount';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { cardUnposted } from '@modules/transaction/use-cases/card-unposted.use-case';
import { financialPeriodService } from '@modules/financial-period';
import { requireUser } from '@modules/user';
import { PERCENT_BASE } from '../budget.constants';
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
    budgetRepository.findByCategoryId(categoryId),
  ]);

  if (!budget) {
    return { percentage: 0, status: 'safe' };
  }

  const [posted, unposted] = await Promise.all([
    transactionRepository.findByPeriodId(userId, currentPeriod.id),
    cardUnposted(userId, currentPeriod),
  ]);
  const transactions = [...posted, ...unposted];

  const categoryExpenses = sumAmounts(
    transactions.filter((tx) => tx.type === 'expense' && tx.category.id === categoryId)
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
