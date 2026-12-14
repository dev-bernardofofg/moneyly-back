import { parseTransactionDate } from '@core/helpers/dates';
import { BadRequestError, NotFoundError } from '@core/errors';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { resolveAccount } from '@modules/account/use-cases/account.use-cases';
import { financialPeriodService } from '@modules/financial-period';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { periodDateFor } from '../helpers/period-date';
import { transactionRepository } from '../repositories/transaction.repository';
import type { SalaryRecurrenceDay, UpdateTransactionData } from '../transaction.types';
import {
  validateCategoryExistsForUser,
  validateIncomeRecurrence,
} from '../validations/transaction.validation';

export const updateTransactionUseCase = async (
  id: string,
  userId: string,
  updateData: UpdateTransactionData
) => {
  if (updateData.categoryId) {
    await validateCategoryExistsForUser(updateData.categoryId, userId);
  }

  // Data, conta e vínculo de salário definem juntos o período (cartão usa o vencimento da fatura;
  // salário, a ocorrência que ele paga): mudar qualquer um recalcula com o valor atual dos outros.
  const linkChanged = updateData.recurringTransactionId !== undefined;
  if (updateData.date || updateData.accountId || linkChanged) {
    const existing = await transactionRepository.findByIdAndUserId(id, userId);
    if (!existing) throw new NotFoundError('Transação não encontrada');

    let type = existing.type;
    if (updateData.type) type = updateData.type;
    let salary: SalaryRecurrenceDay | null = null;
    if (updateData.recurringTransactionId) {
      if (type !== 'income') throw new BadRequestError('Só uma entrada pode ser o salário');
      salary = await validateIncomeRecurrence(updateData.recurringTransactionId, userId);
    }
    // Vínculo que já existia: recorrência apagada depois não pode travar a edição.
    if (!linkChanged && existing.recurringTransactionId) {
      salary = await recurringTransactionRepository.findById(
        existing.recurringTransactionId,
        userId
      );
    }

    // Conta atual pode estar desativada: editar só a data não pode falhar por isso.
    const account = updateData.accountId
      ? await resolveAccount(userId, updateData.accountId)
      : await accountRepository.findByIdAndUserId(existing.accountId, userId);
    if (!account) throw new NotFoundError('Conta não encontrada');
    // Contrato: dia-semântica → instante canônico (meia-noite SP).
    const date = updateData.date ? parseTransactionDate(updateData.date) : existing.date;

    updateData.accountId = account.id;
    updateData.date = date;
    updateData.periodId = await financialPeriodService.findOrCreatePeriodForDate(
      userId,
      periodDateFor(account, date, salary)
    );
  }

  const transaction = await transactionRepository.update(id, userId, updateData);

  if (!transaction) throw new NotFoundError('Transação não encontrada');

  return transaction;
};
