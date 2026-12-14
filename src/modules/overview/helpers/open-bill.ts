import { sumAmounts } from '@core/helpers/amount';
import { spMidnightOf, spParts } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { OPEN_BILL_LOOKAHEAD } from '../overview.constants';
import type { BillAmount, OpenBillCandidate, PaidBillKey } from '../overview.types';

// Vencimentos mensais do cartão a partir de `firstDue`, com o que se sabe de cada fatura.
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
export const pickOpenBill = (candidates: OpenBillCandidate[], today: Date): OpenBillCandidate => {
  const open = candidates.find(
    ({ due, paid, total }) => !paid && (due.getTime() >= today.getTime() || total > 0)
  );
  return open || candidates.at(-1)!;
};
