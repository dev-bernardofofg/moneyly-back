import { ConflictError } from '@core/errors';
import { validateCategoryExistsForUser } from '@modules/transaction/validations/transaction.validation';
import { requireUser } from '@modules/user';
import type { CreateBudgetData } from '../budget.types';
import { budgetRepository } from '../repositories/budget.repository';

export const createBudgetUseCase = async (userId: string, data: CreateBudgetData) => {
  await requireUser(userId);
  await validateCategoryExistsForUser(data.categoryId, userId);

  const existing = await budgetRepository.findByUserIdAndCategoryId(userId, data.categoryId);
  if (existing) throw new ConflictError('Já existe um orçamento para esta categoria');

  const budget = await budgetRepository.create({
    userId,
    categoryId: data.categoryId,
    monthlyLimit: data.monthlyLimit,
  });
  return budget;
};
