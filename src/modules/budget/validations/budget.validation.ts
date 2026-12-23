import { budgetRepository } from '../repositories/budget.repository';
import { NotFoundError } from '@core/errors';

export const validateBudgetExists = async (budgetId: string, userId: string) => {
  const budget = await budgetRepository.findByIdAndUserId(budgetId, userId);
  if (!budget) {
    throw new NotFoundError('Orçamento não encontrado');
  }
  return budget;
};
