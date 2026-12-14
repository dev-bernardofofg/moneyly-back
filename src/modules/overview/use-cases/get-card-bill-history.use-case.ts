import { spMidnight, spMidnightOf, spParts } from '@core/helpers/dates';
import { invoiceDueDate } from '@modules/account/helpers/billing-date';
import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { validateActiveCard } from '@modules/account/validations/account.validation';
import {
  projectCardInstallments,
  toBillLines,
  toInstallmentLines,
} from '@modules/transaction/helpers/project-installments';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import {
  dueRangeOf,
  historyDueDates,
  toHistoryBills,
  toInstallmentItems,
} from '../helpers/card-bill-history';
import { toPeriodBills } from '../helpers/card-bills';
import { toInformedBills } from '../helpers/informed-bills';
import { previousDueOf } from '../helpers/open-bill';
import { HISTORY_BILLS_BACK } from '../overview.constants';
import type { CardBillHistory } from '../overview.types';

/**
 * Faturas de um cartão mês a mês, da mais antiga com lançamento até a última parcela prevista, e
 * as compras parceladas que caem nelas. Mesmas fontes e a mesma regra de total do Saldo Livre.
 */
export const getCardBillHistoryUseCase = async (
  userId: string,
  accountId: string
): Promise<CardBillHistory> => {
  const card = await validateActiveCard(accountId, userId);
  const cards = [card];
  const openDue = invoiceDueDate(spMidnight(new Date()), card.closingDay!, card.dueDay!);
  const { year, month } = spParts(openDue);
  // Um mês de folga antes da primeira coluna possível.
  const knownFrom = spMidnightOf(year, month - HISTORY_BILLS_BACK - 1, card.dueDay!);

  const [rows, periodTotals, payments, openBillRows] = await Promise.all([
    transactionRepository.findBillLines(userId, [card.id]),
    transactionRepository.sumCardBillByPeriod(userId, [card.id], knownFrom),
    cardBillPaymentRepository.findByAccountIds(userId, [card.id]),
    cardOpenBillRepository.findByUserId(userId),
  ]);

  const posted = toInstallmentLines(toBillLines(rows, cards));
  const projected = projectCardInstallments(rows, cards);
  const known = toPeriodBills(periodTotals, cards);
  const dues = historyDueDates(card, openDue, dueRangeOf(known).first, dueRangeOf(projected).last);

  return {
    accountId: card.id,
    bills: toHistoryBills({
      dues,
      openDue,
      known,
      posted,
      projected,
      informed: toInformedBills(openBillRows, [card.id]),
      payments,
    }),
    installmentItems: toInstallmentItems(
      posted,
      projected,
      dues,
      payments.map(({ dueDate }) => dueDate),
      previousDueOf(card, openDue)
    ),
  };
};
