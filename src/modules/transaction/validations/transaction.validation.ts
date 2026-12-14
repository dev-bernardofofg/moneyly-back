import { categoryRepository } from '@modules/category/repositories/category.repository';
import { BadRequestError, NotFoundError } from '@core/errors';
import { isMonthlyIncome } from '@modules/recurring-transaction/helpers/salary-occurrence';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';

export const validateCategoryExistsForUser = async (categoryId: string, userId: string) => {
  const category = await categoryRepository.findByIdAndUserId(categoryId, userId);
  if (!category) {
    throw new NotFoundError('Categoria não encontrada ou não pertence ao usuário');
  }
  return category;
};

// Vínculo de salário: só recorrência mensal de entrada do próprio usuário. A regra do período
// usa o dia do mês, que não existe em recorrência semanal ou anual.
export const validateIncomeRecurrence = async (recurringTransactionId: string, userId: string) => {
  const recurrence = await recurringTransactionRepository.findById(recurringTransactionId, userId);
  if (!recurrence || !isMonthlyIncome(recurrence)) {
    throw new BadRequestError('Recorrência mensal de entrada não encontrada');
  }
  return recurrence;
};
