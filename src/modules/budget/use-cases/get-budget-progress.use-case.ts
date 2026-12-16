import { sumAmounts } from '@core/helpers/amount';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { cardUnposted } from '@modules/transaction/use-cases/card-unposted.use-case';
import type { CategorizedFlowItem } from '@modules/transaction/transaction.types';
import { financialPeriodService } from '@modules/financial-period';
import { requireUser } from '@modules/user';
import { PERCENT_BASE, PERCENTAGE_DECIMALS_FACTOR } from '../budget.constants';
import type { BudgetProgress } from '../budget.types';
import { getBudgetStatus } from '../helpers/budget-status';
import { budgetRepository } from '../repositories/budget.repository';

export const getBudgetProgressUseCase = async (
  userId: string,
  periodId?: string
): Promise<BudgetProgress[]> => {
  await requireUser(userId);

  const [budgets, period] = await Promise.all([
    budgetRepository.getBudgetWithCategory(userId),
    periodId
      ? financialPeriodService.getPeriodById(periodId, userId)
      : financialPeriodService.ensureCurrentPeriodExists(userId),
  ]);

  let transactions: CategorizedFlowItem[] = [];
  if (period) {
    const [posted, unposted] = await Promise.all([
      transactionRepository.findByPeriodId(userId, period.id),
      cardUnposted(userId, period),
    ]);
    transactions = [...posted, ...unposted];
  }

  return budgets.map((budget) => {
    const categoryExpenses = sumAmounts(
      transactions.filter((tx) => tx.type === 'expense' && tx.category.id === budget.category.id)
    );

    const monthlyLimit = Number(budget.monthlyLimit);
    const percentage =
      monthlyLimit > 0
        ? Math.min((categoryExpenses / monthlyLimit) * PERCENT_BASE, PERCENT_BASE)
        : 0;
    const remaining = Math.max(0, monthlyLimit - categoryExpenses);

    return {
      ...budget,
      spent: categoryExpenses,
      remaining,
      percentage: Math.round(percentage * PERCENTAGE_DECIMALS_FACTOR) / PERCENTAGE_DECIMALS_FACTOR,
      status: getBudgetStatus(percentage),
    };
  });
};
