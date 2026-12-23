import type { RecurringTransaction } from '@infra/db/schema.types';
import { ConflictError } from '@core/errors';
import { calculateFirstExecution } from '../helpers/execution-dates';
import { recurringTransactionRepository } from '../repositories/recurring-transaction.repository';
import type { RecurringFrequency } from '../recurring-transaction.types';

export const reactivateRecurringTransactionUseCase = async (
  id: string,
  userId: string
): Promise<RecurringTransaction | null> => {
  const existing = await recurringTransactionRepository.findById(id, userId);
  if (!existing) return null;

  const isExhaustedInstallment =
    existing.totalInstallments !== null &&
    existing.executedInstallments >= existing.totalInstallments;
  if (isExhaustedInstallment) {
    throw new ConflictError(
      'Recorrência parcelada já concluída não pode ser reativada. Crie uma nova recorrência.'
    );
  }

  const nextExecution = calculateFirstExecution(
    existing.frequency as RecurringFrequency,
    existing.dayOfMonth,
    existing.dayOfWeek,
    existing.startDate
  );

  return recurringTransactionRepository.reactivate(id, userId, nextExecution);
};
