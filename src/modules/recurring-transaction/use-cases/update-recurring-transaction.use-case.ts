import type { RecurringTransaction } from '@infra/db/schema.types';
import { ConflictError } from '@core/errors';
import { resolveAccountId } from '@modules/account';
import { validateCategoryExistsForUser } from '@modules/transaction/validations/transaction.validation';
import { calculateFirstExecution } from '../helpers/execution-dates';
import { advanceSchedule } from '../helpers/schedule';
import { recurringTransactionRepository } from '../repositories/recurring-transaction.repository';
import type { UpdateRecurringTransactionInput } from '../recurring-transaction.types';

export const updateRecurringTransactionUseCase = async (
  id: string,
  userId: string,
  data: UpdateRecurringTransactionInput
): Promise<RecurringTransaction | null> => {
  const existing = await recurringTransactionRepository.findById(id, userId);
  if (!existing) return null;

  // Parcelada concluída: o calendário de parcelas já passou por inteiro;
  // editar a recorrência não o realinharia → bloquear para não enganar.
  const isExhaustedInstallment =
    existing.totalInstallments !== null &&
    existing.executedInstallments >= existing.totalInstallments;
  if (isExhaustedInstallment) {
    throw new ConflictError(
      'Recorrência parcelada já concluída não pode ser editada. Edite as transações geradas ou crie uma nova recorrência.'
    );
  }

  // Reenviar a categoria que a recorrência já tem vale mesmo que ela esteja oculta.
  if (data.categoryId && data.categoryId !== existing.categoryId) {
    await validateCategoryExistsForUser(data.categoryId, userId);
  }

  // Vale para as próximas cobranças; as já lançadas ficam na conta em que caíram.
  if (data.accountId) await resolveAccountId(userId, data.accountId);

  const frequencyChanged = data.frequency && data.frequency !== existing.frequency;
  const dayChanged = data.dayOfMonth !== undefined || data.dayOfWeek !== undefined;

  let nextExecution: Date | undefined;
  if (frequencyChanged || dayChanged) {
    let frequency = existing.frequency;
    if (data.frequency != null) frequency = data.frequency;
    let dayOfMonth: number | undefined;
    if (data.dayOfMonth != null) dayOfMonth = data.dayOfMonth;
    else if (existing.dayOfMonth != null) dayOfMonth = existing.dayOfMonth;
    let dayOfWeek: number | undefined;
    if (data.dayOfWeek != null) dayOfWeek = data.dayOfWeek;
    else if (existing.dayOfWeek != null) dayOfWeek = existing.dayOfWeek;

    nextExecution = calculateFirstExecution(frequency, dayOfMonth, dayOfWeek, existing.startDate);
  }

  const payload: Parameters<typeof recurringTransactionRepository.update>[2] = { ...data };
  if (!nextExecution) return recurringTransactionRepository.update(id, userId, payload);

  payload.nextExecution = nextExecution;
  // A ocorrência que já venceu e o cron ainda não consumiu sairia do calendário com a troca
  // de dia: consome pelo calendário antigo, que é o que ela seguia.
  if (existing.isActive) {
    const { advanced } = advanceSchedule(existing, new Date());
    if (advanced > 0) {
      const executed = existing.executedInstallments + advanced;
      let total = existing.totalInstallments;
      if (data.totalInstallments != null) total = data.totalInstallments;
      payload.executedInstallments = executed;
      if (total !== null && executed >= total) payload.isActive = false;
    }
  }

  const updated = await recurringTransactionRepository.update(
    id,
    userId,
    payload,
    existing.nextExecution
  );
  if (!updated) {
    throw new ConflictError('A recorrência foi alterada por outra operação. Tente novamente.');
  }
  return updated;
};
