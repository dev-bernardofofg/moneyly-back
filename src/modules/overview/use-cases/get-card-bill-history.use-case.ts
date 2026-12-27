import { spMidnight, spMidnightOf, spParts } from '@core/helpers/dates';
import {
  cardBillPaymentRepository,
  cardOpenBillRepository,
  invoiceDueDate,
  toInformedBills,
  validateActiveCard,
} from '@modules/account';
import {
  projectCardInstallments,
  toBillLines,
  toInstallmentLines,
  transactionRepository,
} from '@modules/transaction';
import {
  dueRangeOf,
  historyDueDates,
  toHistoryBills,
  toInstallmentItems,
} from '../helpers/card-bill-history';
import { toDueBills } from '../helpers/card-bills';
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

  const [rows, dueTotals, categoryTotals, payments, openBillRows] = await Promise.all([
    transactionRepository.findBillLines(userId, [card.id]),
    transactionRepository.sumCardBillByDue(userId, [card.id], knownFrom),
    transactionRepository.sumCardBillByDueAndCategory(userId, card.id, knownFrom),
    cardBillPaymentRepository.findByAccountIds(userId, [card.id]),
    cardOpenBillRepository.findByUserId(userId),
  ]);

  const posted = toInstallmentLines(toBillLines(rows, cards));
  const projected = projectCardInstallments(rows, cards);
  const known = toDueBills(dueTotals);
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
      categoryTotals,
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
