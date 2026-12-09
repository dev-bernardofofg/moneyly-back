import { BadRequestError, NotFoundError } from '@core/errors';
import { parseTransactionDate } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { validateActiveAccount } from '@modules/account/validations/account.validation';
import { financialPeriodService } from '@modules/financial-period';
import { transferRepository } from '../repositories/transfer.repository';
import type { CreateTransferInput } from '../transfer.types';

// Só entre contas correntes e caixinhas: pagar fatura não é transferência (as compras já contaram).
export const validateTransferAccount = async (accountId: string, userId: string) => {
  const account: Account = await validateActiveAccount(accountId, userId);
  if (account.type === 'credit_card') {
    throw new BadRequestError('Transferência é só entre contas correntes e caixinhas');
  }
  return account;
};

export const createTransferUseCase = async (userId: string, data: CreateTransferInput) => {
  await Promise.all([
    validateTransferAccount(data.fromAccountId, userId),
    validateTransferAccount(data.toAccountId, userId),
  ]);
  const date = parseTransactionDate(data.date);
  if (date.getTime() > Date.now()) throw new BadRequestError('A data não pode ser no futuro.');
  let description: string | null = null;
  if (data.description != null) description = data.description;
  return transferRepository.create({
    userId,
    fromAccountId: data.fromAccountId,
    toAccountId: data.toAccountId,
    amount: data.amount,
    date,
    description,
  });
};

export const listTransfersUseCase = async (userId: string, periodId?: string) => {
  const period = periodId
    ? await financialPeriodService.getPeriodById(periodId, userId)
    : await financialPeriodService.ensureCurrentPeriodExists(userId);
  if (!period) throw new NotFoundError('Período não encontrado');
  return transferRepository.findInRange(
    userId,
    new Date(period.startDate),
    new Date(period.endDate)
  );
};

export const deleteTransferUseCase = async (id: string, userId: string) => {
  const removed = await transferRepository.delete(id, userId);
  if (!removed) throw new NotFoundError('Transferência não encontrada');
};
