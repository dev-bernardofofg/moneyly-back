import { parseTransactionDate } from '@core/helpers/dates';
import { logger } from '@core/lib/logger';
import { billDueDateFor } from '@modules/account/helpers/billing-date';
import { withResolvedAccount } from '@modules/account/use-cases/account.use-cases';
import { financialPeriodService } from '@modules/financial-period';
import { notifyTransactionCreated } from '@modules/notification';
import { periodDateFor } from '../helpers/period-date';
import { transactionRepository } from '../repositories/transaction.repository';
import type { Account } from '@infra/db/schema.types';
import type { ITransaction } from '../transaction.types';
import { validateCategoryExistsForUser } from '../validations/transaction.validation';

export const createTransactionUseCase = async (userId: string, transaction: ITransaction) => {
  // Reenvio do mesmo envio: devolve a linha criada, sem validar, notificar nem assentar de novo.
  if (transaction.idempotencyKey) {
    const replay = await transactionRepository.findByIdempotencyKey(
      userId,
      transaction.idempotencyKey
    );
    if (replay) return replay;
  }

  await validateCategoryExistsForUser(transaction.category, userId);
  return withResolvedAccount(userId, transaction.accountId, (account) =>
    createOnAccount(userId, transaction, account)
  );
};

const createOnAccount = async (userId: string, transaction: ITransaction, account: Account) => {
  // Contrato: dia-semântica → instante canônico (meia-noite SP).
  const transactionDate = parseTransactionDate(transaction.date);

  // Cartão: o período é o do fechamento da fatura, não o da compra.
  const periodId = await financialPeriodService.findOrCreatePeriodForDate(
    userId,
    periodDateFor(account, transactionDate, null)
  );

  let recurringTransactionId: string | null = null;
  if (transaction.recurringTransactionId != null) {
    recurringTransactionId = transaction.recurringTransactionId;
  }

  const billDueDate = billDueDateFor(account, transactionDate);

  const created = await transactionRepository.createOnce({
    userId,
    type: transaction.type,
    title: transaction.title,
    amount: transaction.amount,
    categoryId: transaction.category,
    description: transaction.description || null,
    date: transactionDate,
    periodId,
    billDueDate,
    recurringTransactionId,
    accountId: account.id,
    idempotencyKey: transaction.idempotencyKey,
  });
  if (!created) {
    // Dois envios com a mesma chave chegaram juntos e o outro gravou primeiro.
    const winner = await transactionRepository.findByIdempotencyKey(
      userId,
      transaction.idempotencyKey!
    );
    if (!winner) throw new Error('Falha ao criar transação');
    return winner;
  }
  const newTransaction = created;
  await financialPeriodService.settleRows(userId, [newTransaction.id]);

  try {
    await notifyTransactionCreated(newTransaction);
  } catch (error) {
    // Falha de notificação nunca quebra a criação da transação.
    logger.error('[transactions] transaction notification failed', error as Error);
  }

  return newTransaction;
};
