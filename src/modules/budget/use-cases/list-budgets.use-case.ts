import { PERCENT_BASE } from '@core/helpers/percent.constants';
import { findCardIds } from '@modules/account';
import { flowTotals } from '@modules/transaction/helpers/flow-totals';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { cardUnposted } from '@modules/transaction/use-cases/card-unposted.use-case';
import { financialPeriodService } from '@modules/financial-period';
import { NotFoundError } from '@core/errors';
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

  const [posted, unposted, cardIds] = await Promise.all([
    transactionRepository.findByPeriodId(userId, currentPeriod.id),
    cardUnposted(userId, currentPeriod),
    findCardIds(userId),
  ]);
  const transactions = [...posted, ...unposted];

  return budgets.map((budget) => {
    const { expense: spent } = flowTotals(
      transactions.filter((tx) => tx.category.id === budget.category.id),
      cardIds
    );

    const monthlyLimit = Number(budget.monthlyLimit);
    const remaining = monthlyLimit - spent;
    let exactPercentage = 0;
    if (monthlyLimit > 0) exactPercentage = (spent / monthlyLimit) * PERCENT_BASE;

    return {
      ...budget,
      spent,
      remaining,
      percentage: Math.round(exactPercentage),
      status: getBudgetStatus(exactPercentage),
    };
  });
};
