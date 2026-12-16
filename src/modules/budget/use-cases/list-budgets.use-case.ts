import { sumAmounts } from '@core/helpers/amount';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { cardUnposted } from '@modules/transaction/use-cases/card-unposted.use-case';
import { financialPeriodService } from '@modules/financial-period';
import { NotFoundError } from '@core/errors';
import { PERCENT_BASE } from '../budget.constants';
import { getBudgetStatus } from '../helpers/budget-status';
import { budgetRepository } from '../repositories/budget.repository';

export const listBudgetsUseCase = async (userId: string, periodId?: string) => {
  const [budgets, period] = await Promise.all([
    budgetRepository.getBudgetWithCategory(userId),
    periodId
      ? financialPeriodService.getPeriodById(periodId, userId)
      : financialPeriodService.ensureCurrentPeriodExists(userId),
  ]);

  if (!period) throw new NotFoundError('Período não encontrado');

  const currentPeriod = period;

  const [posted, unposted] = await Promise.all([
    transactionRepository.findByPeriodId(userId, currentPeriod.id),
    cardUnposted(userId, currentPeriod),
  ]);
  const transactions = [...posted, ...unposted];

  return budgets.map((budget) => {
    const spent = sumAmounts(
      transactions.filter((tx) => tx.type === 'expense' && tx.category.id === budget.category.id)
    );

    const monthlyLimit = Number(budget.monthlyLimit);
    const remaining = monthlyLimit - spent;
    const percentage = monthlyLimit > 0 ? Math.round((spent / monthlyLimit) * PERCENT_BASE) : 0;

    return {
      ...budget,
      spent,
      remaining,
      percentage,
      status: getBudgetStatus(percentage),
    };
  });
};
