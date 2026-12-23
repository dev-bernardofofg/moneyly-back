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
  // Reenvio do mesmo envio: devolve a transferência criada, sem validar de novo.
  if (data.idempotencyKey) {
    const replay = await transferRepository.findByIdempotencyKey(userId, data.idempotencyKey);
    if (replay) return replay;
  }

  await Promise.all([
    validateTransferAccount(data.fromAccountId, userId),
    validateTransferAccount(data.toAccountId, userId),
  ]);
  const date = parseTransactionDate(data.date);
  if (date.getTime() > Date.now()) throw new BadRequestError('A data não pode ser no futuro.');
  let description: string | null = null;
  if (data.description != null) description = data.description;
  const created = await transferRepository.createOnce({
    userId,
    fromAccountId: data.fromAccountId,
    toAccountId: data.toAccountId,
    amount: data.amount,
    date,
    description,
    idempotencyKey: data.idempotencyKey,
  });
  if (created) return created;

  // Dois envios com a mesma chave chegaram juntos e o outro gravou primeiro.
  const winner = await transferRepository.findByIdempotencyKey(userId, data.idempotencyKey!);
  if (!winner) throw new Error('Falha ao criar transferência');
  return winner;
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
