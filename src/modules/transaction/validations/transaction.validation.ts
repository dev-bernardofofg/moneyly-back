import { categoryRepository } from '@modules/category/repositories/category.repository';
import { BadRequestError, NotFoundError } from '@core/errors';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';

export const validateCategoryExistsForUser = async (categoryId: string, userId: string) => {
  const category = await categoryRepository.findByIdAndUserId(categoryId, userId);
  if (!category) {
    throw new NotFoundError('Categoria não encontrada ou não pertence ao usuário');
  }
  return category;
};

// Vínculo de salário: só recorrência de entrada do próprio usuário.
export const validateIncomeRecurrence = async (recurringTransactionId: string, userId: string) => {
  const recurrence = await recurringTransactionRepository.findById(recurringTransactionId, userId);
  if (!recurrence || recurrence.type !== 'income') {
    throw new BadRequestError('Recorrência de entrada não encontrada');
  }
  return recurrence;
};
