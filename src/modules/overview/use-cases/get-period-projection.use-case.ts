import { sumAmounts } from '@core/helpers/amount';
import { spMidnight } from '@core/helpers/dates';
import { NotFoundError } from '@core/errors';
import { cardIdsOf } from '@modules/account/helpers/card-ids';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { financialPeriodService, periodLabelOf } from '@modules/financial-period';
import { containing } from '@modules/financial-period/helpers/timeline';
import { occurrencesBetween } from '@modules/recurring-transaction/helpers/occurrences';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { flowTotals } from '@modules/transaction/helpers/flow-totals';
import { periodDateFor } from '@modules/transaction/helpers/period-date';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { cardUnposted } from '@modules/transaction/use-cases/card-unposted.use-case';
import { transferLegs } from '@modules/transfer/helpers/transfer-legs';
import { transferRepository } from '@modules/transfer/repositories/transfer.repository';
import { requireUser } from '@modules/user';
import { buildOpeningBalances } from '../helpers/carry-over';
import { isChargeInformed, toInformedBills } from '../helpers/informed-bills';
import { getOccurrenceKey, materializedOccurrenceKeys } from '../helpers/occurrence-key';
import type { PeriodOccurrence } from '../overview.types';

export const getPeriodProjectionUseCase = async (userId: string, periodId?: string) => {
  await requireUser(userId);

  const period = periodId
    ? await financialPeriodService.getPeriodById(periodId, userId)
    : await financialPeriodService.ensureCurrentPeriodExists(userId);

  if (!period) throw new NotFoundError('Período não encontrado');

  const startDate = new Date(period.startDate);
  const endDate = new Date(period.endDate);

  const [transactions, accounts, periodTransfers, recurrences, unposted, openBillRows] =
    await Promise.all([
      transactionRepository.findByPeriodId(userId, period.id),
      accountRepository.findAllByUserId(userId),
      transferRepository.findInRange(userId, startDate, endDate),
      recurringTransactionRepository.findByUserId(userId),
      cardUnposted(userId, period),
      cardOpenBillRepository.findByUserId(userId),
    ]);

  // Com saldo inicial informado, o que veio antes dele já está no saldo e não entra de novo.
  const balances = buildOpeningBalances(accounts, endDate);
  const counted = transactions.filter(balances.counts);
  const cardIds = cardIdsOf(accounts);
  const informed = toInformedBills(openBillRows, [...cardIds]);

  const { income: realizedIncome, expense: realizedExpense } = flowTotals(
    [...counted, ...unposted],
    cardIds
  );
  // Transferência não é receita nem despesa; só pesa quando uma ponta caiu antes do saldo
  // inicial da conta (já estava nele). Normalmente soma zero.
  const transfersNet = periodTransfers
    .flatMap(transferLegs)
    .filter(balances.counts)
    .reduce((total, leg) => total + (leg.type === 'income' ? leg.amount : -leg.amount), 0);

  const materializedRecurrences = materializedOccurrenceKeys(transactions, recurrences);

  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const defaultAccount = accounts.find((account) => account.isDefault);
  // O limite inferior é exclusivo: a ocorrência de hoje à meia-noite segue prevista até haver lançamento ligado.
  const afterToday = new Date(spMidnight(new Date()).getTime() - 1);

  const occurrences: PeriodOccurrence[] = recurrences.flatMap((rec) => {
    const account = (rec.accountId && accountById.get(rec.accountId)) || defaultAccount;

    return occurrencesBetween(rec, afterToday, endDate)
      .filter((date) => {
        if (materializedRecurrences.has(getOccurrenceKey(rec.id, date))) return false;
        // Cobrança no cartão conta no período em que a fatura dela fecha, como a compra lançada.
        if (account?.type === 'credit_card') {
          if (isChargeInformed(informed, account, date)) return false;
          return containing([{ startDate, endDate }], periodDateFor(account, date, null)) !== null;
        }
        return date.getTime() >= startDate.getTime() && date.getTime() < endDate.getTime();
      })
      .map((date) => ({
        recurringTransactionId: rec.id,
        title: rec.title,
        type: rec.type,
        amount: Number(rec.amount),
        date: date.toISOString(),
        categoryId: rec.categoryId,
      }));
  });

  return {
    period: {
      id: period.id,
      startDate: period.startDate,
      endDate: period.endDate,
      label: periodLabelOf(period),
    },
    realized: {
      income: realizedIncome,
      expense: realizedExpense,
      balance: realizedIncome - realizedExpense + transfersNet,
    },
    projected: {
      recurringIncome: sumAmounts(occurrences.filter((o) => o.type === 'income')),
      recurringExpense: sumAmounts(occurrences.filter((o) => o.type === 'expense')),
      occurrences,
    },
  };
};
