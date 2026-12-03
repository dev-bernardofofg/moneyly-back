import { NotFoundError } from '@core/errors';
import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';
import { resolveDueDate } from '../helpers/resolve-due-date';
import { validateActiveCard } from '@modules/account/validations/account.validation';

export const markBillPaidUseCase = async (userId: string, accountId: string, dueDate: string) => {
  const card = await validateActiveCard(accountId, userId);
  return cardBillPaymentRepository.markManual({
    userId,
    accountId,
    dueDate: resolveDueDate(card, dueDate),
  });
};

export const unmarkBillPaidUseCase = async (userId: string, accountId: string, dueDate: string) => {
  const card = await validateActiveCard(accountId, userId);
  const removed = await cardBillPaymentRepository.remove({
    userId,
    accountId,
    dueDate: resolveDueDate(card, dueDate),
  });
  if (!removed) throw new NotFoundError('Fatura não estava marcada como paga');
};
