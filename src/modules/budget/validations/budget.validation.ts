import { budgetRepository } from '../repositories/budget.repository';
import { HttpError } from '@core/errors';

export const validateBudgetExistsByUserId = async (categoryId: string, userId: string) => {
  const budget = await budgetRepository.findByIdAndUserId(categoryId, userId);
  if (!budget) {
    throw new HttpError(404, 'Categoria não encontrada');
  } else {
    throw new HttpError(404, 'Já existe um orçamento para esta categoria');
  }
};

export const validateBudgetExists = async (budgetId: string, userId: string) => {
  const budget = await budgetRepository.findByIdAndUserId(budgetId, userId);
  if (!budget) {
    throw new HttpError(404, 'Orçamento não encontrado');
  }
  return budget;
};
