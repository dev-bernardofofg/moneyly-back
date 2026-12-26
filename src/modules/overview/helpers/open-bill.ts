import { sumAmounts } from '@core/helpers/amount';
import { spMidnightOf, spParts } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { OPEN_BILL_LOOKAHEAD } from '../overview.constants';
import type { BillAmount } from '@modules/account';
import type { OpenBillCandidate, PaidBillKey } from '../overview.types';

export const previousDueOf = (card: Pick<Account, 'dueDay'>, due: Date): Date => {
  const { year, month } = spParts(due);
  return spMidnightOf(year, month - 1, card.dueDay!);
};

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

// Fatura paga já saiu; vencida sem valor não tem o que marcar. Vencida só fica enquanto o extrato
// da conta corrente não alcança o vencimento, a mesma regra do Saldo Livre. Todas puladas: vale a última.
export const pickOpenBill = (
  candidates: OpenBillCandidate[],
  today: Date,
  coverage: Date
): OpenBillCandidate => {
  const open = candidates.find(
    ({ due, paid, total }) =>
      !paid &&
      (due.getTime() >= today.getTime() || (total > 0 && due.getTime() > coverage.getTime()))
  );
  return open || candidates.at(-1)!;
};
