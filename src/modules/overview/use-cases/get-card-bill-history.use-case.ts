import { spMidnight, spMidnightOf, spParts } from '@core/helpers/dates';
import {
  accountRepository,
  cardBillPaymentRepository,
  cardOpenBillRepository,
  invoiceDueDate,
  toInformedBills,
  validateActiveCard,
} from '@modules/account';
import { financialPeriodService } from '@modules/financial-period';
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
import { checkingCoverage } from '../helpers/free-balance-dates';
import { firstOwedDueOf, openBillCandidates, pickOpenBill } from '../helpers/open-bill';
import { HISTORY_BILLS_BACK } from '../overview.constants';
import type { CardBillHistory } from '../overview.types';

/**
 * Faturas de um cartão mês a mês, da mais antiga com lançamento ou valor informado até a última com
 * parcela prevista, valor informado ou a primeira sem pagamento, e as compras parceladas delas. Mesmas fontes e a mesma regra de total do Saldo Livre.
 */
export const getCardBillHistoryUseCase = async (
  userId: string,
  accountId: string
): Promise<CardBillHistory> => {
  const card = await validateActiveCard(accountId, userId);
  const period = await financialPeriodService.ensureCurrentPeriodExists(userId);
  const cards = [card];
  const today = spMidnight(new Date());
  const openDue = invoiceDueDate(today, card.closingDay!, card.dueDay!);
  const { year, month } = spParts(openDue);
  // Um mês de folga antes da primeira coluna possível.
  const knownFrom = spMidnightOf(year, month - HISTORY_BILLS_BACK - 1, card.dueDay!);

  const [accounts, rows, dueTotals, categoryTotals, payments, openBillRows] = await Promise.all([
    accountRepository.findActiveByUserId(userId),
    transactionRepository.findBillLines(userId, [card.id]),
    transactionRepository.sumCardBillByDue(userId, [card.id], knownFrom),
    transactionRepository.sumCardBillByDueAndCategory(userId, card.id, knownFrom),
    cardBillPaymentRepository.findByAccountIds(userId, [card.id]),
    cardOpenBillRepository.findByUserId(userId),
  ]);

  const posted = toInstallmentLines(toBillLines(rows, cards));
  const projected = projectCardInstallments(rows, cards);
  const known = toDueBills(dueTotals);
  const informed = toInformedBills(openBillRows, [card.id]);
  // Com a aberta paga, o dashboard passa para a próxima sem pagamento. Da aberta em diante tudo
  // vence depois de hoje: valor e cobertura não mudam a escolha.
  const owed = pickOpenBill(openBillCandidates(card, openDue, [], payments), today, today);
  const dues = historyDueDates(
    card,
    openDue,
    dueRangeOf([...known, ...informed]).first,
    dueRangeOf([...projected, ...informed, owed]).last
  );

  const coverage = checkingCoverage(
    accounts.filter((account) => account.type === 'checking'),
    today
  );

  return {
    accountId: card.id,
    bills: toHistoryBills({
      dues,
      openDue,
      known,
      posted,
      projected,
      informed,
      payments,
      categoryTotals,
    }),
    installmentItems: toInstallmentItems(
      posted,
      projected,
      dues,
      payments.map(({ dueDate }) => dueDate),
      firstOwedDueOf(card, period.startDate),
      { today, coverage }
    ),
  };
};
