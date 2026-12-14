import { parseTransactionDate } from '@core/helpers/dates';
import { logger } from '@core/lib/logger';
import { resolveAccount } from '@modules/account/use-cases/account.use-cases';
import { financialPeriodService } from '@modules/financial-period';
import { notifyTransactionCreated } from '@modules/notification';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { periodDateFor } from '../helpers/period-date';
import { transactionRepository } from '../repositories/transaction.repository';
import type { ITransaction, SalaryRecurrenceDay } from '../transaction.types';
import { validateCategoryExistsForUser } from '../validations/transaction.validation';

export const createTransactionUseCase = async (userId: string, transaction: ITransaction) => {
  await validateCategoryExistsForUser(transaction.category, userId);

  // Contrato: dia-semântica → instante canônico (meia-noite SP).
  const transactionDate = parseTransactionDate(transaction.date);

  const account = await resolveAccount(userId, transaction.accountId);
  // Cartão: o período é o do vencimento da fatura, não o da compra.
  let recurringTransactionId: string | null = null;
  let salary: SalaryRecurrenceDay | null = null;
  if (transaction.recurringTransactionId != null) {
    recurringTransactionId = transaction.recurringTransactionId;
    if (transaction.type === 'income') {
      salary = await recurringTransactionRepository.findById(recurringTransactionId, userId);
    }
  }
  const periodId = await financialPeriodService.findOrCreatePeriodForDate(
    userId,
    periodDateFor(account, transactionDate, salary)
  );

  const newTransaction = await transactionRepository.create({
    userId,
    type: transaction.type,
    title: transaction.title,
    amount: transaction.amount,
    categoryId: transaction.category,
    description: transaction.description || null,
    date: transactionDate,
    periodId,
    recurringTransactionId,
    accountId: account.id,
  });

  try {
    await notifyTransactionCreated(newTransaction);
  } catch (error) {
    // Falha de notificação nunca quebra a criação da transação.
    logger.error('[transactions] transaction notification failed', error as Error);
  }

  return newTransaction;
};
