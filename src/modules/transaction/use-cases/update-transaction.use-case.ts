import { parseTransactionDate } from '@core/helpers/dates';
import { NotFoundError } from '@core/errors';
import { billingDateFor } from '@modules/account/helpers/billing-date';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { resolveAccount } from '@modules/account/use-cases/account.use-cases';
import { financialPeriodService } from '@modules/financial-period';
import { transactionRepository } from '../repositories/transaction.repository';
import type { UpdateTransactionData } from '../transaction.types';
import { validateCategoryExistsForUser } from '../validations/transaction.validation';

export const updateTransactionUseCase = async (
  id: string,
  userId: string,
  updateData: UpdateTransactionData
) => {
  if (updateData.categoryId) {
    await validateCategoryExistsForUser(updateData.categoryId, userId);
  }

  // Data e conta definem juntas o período (cartão usa o vencimento da fatura): mudar
  // qualquer uma recalcula com o valor atual da outra.
  if (updateData.date || updateData.accountId) {
    const existing = await transactionRepository.findByIdAndUserId(id, userId);
    if (!existing) throw new NotFoundError('Transação não encontrada');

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
      billingDateFor(account, date)
    );
  }

  const transaction = await transactionRepository.update(id, userId, updateData);

  if (!transaction) throw new NotFoundError('Transação não encontrada');

  return transaction;
};
