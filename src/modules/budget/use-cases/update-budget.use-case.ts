import { requireUser } from '@modules/user';
import type { UpdateBudgetData } from '../budget.types';
import { budgetRepository } from '../repositories/budget.repository';
import { validateBudgetExists } from '../validations/budget.validation';

export const updateBudgetUseCase = async (
  userId: string,
  budgetId: string,
  data: UpdateBudgetData
) => {
  await requireUser(userId);
  await validateBudgetExists(budgetId, userId);

  const budget = await budgetRepository.update(budgetId, userId, {
    monthlyLimit: data.monthlyLimit,
  });

  return budget;
};
