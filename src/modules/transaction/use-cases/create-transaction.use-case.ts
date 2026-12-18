import { parseTransactionDate } from '@core/helpers/dates';
import { logger } from '@core/lib/logger';
import { billDueDateFor } from '@modules/account/helpers/billing-date';
import { resolveAccount } from '@modules/account/use-cases/account.use-cases';
import { financialPeriodService } from '@modules/financial-period';
import { notifyTransactionCreated } from '@modules/notification';
import { periodDateFor } from '../helpers/period-date';
import { transactionRepository } from '../repositories/transaction.repository';
import type { ITransaction } from '../transaction.types';
import { validateCategoryExistsForUser } from '../validations/transaction.validation';

export const createTransactionUseCase = async (userId: string, transaction: ITransaction) => {
  await validateCategoryExistsForUser(transaction.category, userId);

  // Contrato: dia-semântica → instante canônico (meia-noite SP).
  const transactionDate = parseTransactionDate(transaction.date);

  const account = await resolveAccount(userId, transaction.accountId);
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

  const newTransaction = await transactionRepository.create({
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
  });
  await financialPeriodService.settleRows(userId, [newTransaction.id]);

  try {
    await notifyTransactionCreated(newTransaction);
  } catch (error) {
    // Falha de notificação nunca quebra a criação da transação.
    logger.error('[transactions] transaction notification failed', error as Error);
  }

  return newTransaction;
};
