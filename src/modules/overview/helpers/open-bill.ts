import { sumAmounts } from '@core/helpers/amount';
import { spMidnightOf, spParts } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { nextDueDate } from '@modules/account';
import type { BillAmount } from '@modules/account';
import { OPEN_BILL_LOOKAHEAD } from '../overview.constants';
import type { OpenBillCandidate, PaidBillKey } from '../overview.types';
import { isStillDue } from './free-balance-dates';

export const previousDueOf = (card: Pick<Account, 'dueDay'>, due: Date): Date => {
  const { year, month } = spParts(due);
  return spMidnightOf(year, month - 1, card.dueDay!);
};

// A fatura anterior ao primeiro vencimento do período: sem pagamento e com valor, ainda é a devida.
// Antes dela o histórico pode não ter marcação.
export const firstOwedDueOf = (card: Pick<Account, 'dueDay'>, periodStart: Date): Date =>
  previousDueOf(card, nextDueDate(card.dueDay!, periodStart));

export const openBillCandidates = (
  card: Pick<Account, 'id' | 'dueDay'>,
  firstDue: Date,
  bills: BillAmount[],
  payments: PaidBillKey[]
): OpenBillCandidate[] => {
  const { year, month } = spParts(firstDue);
  return Array.from({ length: OPEN_BILL_LOOKAHEAD }, (_, index) => {
    const due = spMidnightOf(year, month + index, card.dueDay!);
    const isThisBill = (accountId: string, date: Date) =>
      accountId === card.id && date.getTime() === due.getTime();
    return {
      due,
      paid: payments.some(({ accountId, dueDate }) => isThisBill(accountId, dueDate)),
      total: sumAmounts(bills.filter((bill) => isThisBill(bill.accountId, bill.due))),
    };
  });
};

// Fatura paga já saiu; vencida sem valor não tem o que marcar. Todas puladas: vale a última.
export const pickOpenBill = (
  candidates: OpenBillCandidate[],
  today: Date,
  coverage: Date
): OpenBillCandidate => {
  const open = candidates.find(
    ({ due, paid, total }) =>
      !paid && isStillDue(due, today, coverage) && (due.getTime() >= today.getTime() || total > 0)
  );
  return open || candidates.at(-1)!;
};
