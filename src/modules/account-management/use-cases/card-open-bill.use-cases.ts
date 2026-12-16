import { BadRequestError } from '@core/errors';
import { spMidnight } from '@core/helpers/dates';
import { closingDateOf, invoiceDueDate } from '@modules/account/helpers/billing-date';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { validateActiveAccount } from '@modules/account/validations/account.validation';
import { financialPeriodService } from '@modules/financial-period';
import { toOpenBill } from '../helpers/open-bill';

export const saveOpenBillUseCase = async (userId: string, accountId: string, amount: number) => {
  const account = await validateActiveAccount(accountId, userId);
  if (account.type !== 'credit_card') throw new BadRequestError('Só cartão tem fatura aberta');

  const informedAt = spMidnight(new Date());
  const dueDate = invoiceDueDate(informedAt, account.closingDay!, account.dueDay!);
  // A tela de faturas precisa do período do fechamento mesmo sem compra lançada nele.
  const closing = closingDateOf(dueDate, account.closingDay!, account.dueDay!);
  await financialPeriodService.findOrCreatePeriodForDate(userId, closing);
  const saved = await cardOpenBillRepository.upsert({
    userId,
    accountId,
    dueDate,
    amount,
    informedAt,
  });
  return toOpenBill(saved);
};
