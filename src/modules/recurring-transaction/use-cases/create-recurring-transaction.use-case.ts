import type { RecurringTransaction } from '@infra/db/schema.types';
import { resolveAccountId } from '@modules/account';
import { financialPeriodService } from '@modules/financial-period';
import { validateCategoryExistsForUser } from '@modules/transaction/validations/transaction.validation';
import { calcMonthsNeeded } from '../helpers/installments';
import { buildNewRecurrence } from '../helpers/new-recurrence';
import { recurringTransactionRepository } from '../repositories/recurring-transaction.repository';
import type { CreateRecurringTransactionInput } from '../recurring-transaction.types';

export const createRecurringTransactionUseCase = async (
  userId: string,
  data: CreateRecurringTransactionInput
): Promise<RecurringTransaction> => {
  // Reenvio do mesmo envio: devolve a recorrência criada, sem validar nem estender períodos de novo.
  if (data.idempotencyKey) {
    const replay = await recurringTransactionRepository.findByIdempotencyKey(
      userId,
      data.idempotencyKey
    );
    if (replay) return replay;
  }

  await validateCategoryExistsForUser(data.categoryId, userId);

  if (data.accountId) await resolveAccountId(userId, data.accountId);

  const months = calcMonthsNeeded(data.frequency, data.totalInstallments);
  const [recurring] = await Promise.all([
    recurringTransactionRepository.createOnce(buildNewRecurrence(userId, data, new Date())),
    financialPeriodService.createNextPeriods(userId, months),
  ]);
  if (recurring) return recurring;

  // Dois envios com a mesma chave chegaram juntos e o outro gravou primeiro.
  const winner = await recurringTransactionRepository.findByIdempotencyKey(
    userId,
    data.idempotencyKey!
  );
  if (!winner) throw new Error('Falha ao criar transação recorrente');
  return winner;
};
