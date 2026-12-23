import { budgetRepository } from '../repositories/budget.repository';
import { HttpError } from '@core/errors';

export const validateBudgetExists = async (budgetId: string, userId: string) => {
  const budget = await budgetRepository.findByIdAndUserId(budgetId, userId);
  if (!budget) {
    throw new HttpError(404, 'Orçamento não encontrado');
  }
  return budget;
};
