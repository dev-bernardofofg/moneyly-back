import type { Account, Transfer } from '@infra/db/schema.types';
import { nearestClosedDueDate, resolveBillAmount } from '@modules/account';
import type { BillAmount, IBillPaymentOutflow, InformedBill } from '@modules/account';
import type { IAccountCategoryFlow } from '@modules/transaction';
import type {
  IIdentifiedBill,
  IMoneyFlowAccount,
  IMoneyFlowBillPayment,
  IMoneyFlowCategory,
  IMoneyFlowTransfer,
} from '../overview.types';

// Parcela prevista nunca cria fatura aqui: a real pode ser maior, e o valor igual seria coincidência.
export const settleableBills = (
  known: BillAmount[],
  projected: BillAmount[],
  informed: InformedBill[]
): BillAmount[] => {
  const bills = new Map<string, BillAmount>();
  const keyOf = ({ accountId, due }: Pick<BillAmount, 'accountId' | 'due'>) =>
    `${accountId}:${due.getTime()}`;
  for (const { accountId, due, amount } of known) {
    const key = keyOf({ accountId, due });
    const bill = bills.get(key);
    if (bill) bill.amount += amount;
    else bills.set(key, { accountId, due, amount });
  }
  // Informada sem compra também leva as parcelas, como no total que o app mostra.
  for (const { accountId, due } of informed) {
    const key = keyOf({ accountId, due });
    if (!bills.has(key)) bills.set(key, { accountId, due, amount: 0 });
  }
  for (const row of projected) {
    const bill = bills.get(keyOf(row));
    if (bill) bill.amount += row.amount;
  }
  for (const { accountId, due, amount } of informed) {
    const bill = bills.get(keyOf({ accountId, due }))!;
    bill.amount = resolveBillAmount(bill.amount, amount).amount;
  }
  return [...bills.values()];
};

export const identifyBill = (
  payment: Pick<IBillPaymentOutflow, 'amount' | 'date'>,
  cards: Account[],
  bills: BillAmount[]
): IIdentifiedBill | null => {
  const matchingDue = (card: Account) => {
    if (!card.closingDay || !card.dueDay) return null;
    const due = nearestClosedDueDate(card, payment.date);
    if (!due) return null;
    const matches = bills.some(
      (bill) =>
        bill.accountId === card.id &&
        bill.due.getTime() === due.getTime() &&
        bill.amount === payment.amount
    );
    if (!matches) return null;
    return due;
  };

  if (cards.length === 1) return { card: cards[0]!, dueDate: matchingDue(cards[0]!) };

  const found = cards.flatMap((card) => {
    const dueDate = matchingDue(card);
    if (!dueDate) return [];
    return [{ card, dueDate }];
  });
  if (found.length !== 1) return null;
  return found[0]!;
};

export const sumTransfers = (
  transfers: Pick<Transfer, 'fromAccountId' | 'toAccountId' | 'amount'>[]
): IMoneyFlowTransfer[] => {
  const totals = new Map<string, IMoneyFlowTransfer>();
  for (const { fromAccountId, toAccountId, amount } of transfers) {
    const key = `${fromAccountId}:${toAccountId}`;
    let total = totals.get(key);
    if (!total) {
      total = { fromAccountId, toAccountId, amount: 0, count: 0 };
      totals.set(key, total);
    }
    total.amount += amount;
    total.count += 1;
  }
  return [...totals.values()].sort(
    (a, b) =>
      b.amount - a.amount ||
      a.fromAccountId.localeCompare(b.fromAccountId) ||
      a.toAccountId.localeCompare(b.toAccountId)
  );
};

export const toFlowCategories = (
  rows: IAccountCategoryFlow[],
  type: IAccountCategoryFlow['type']
): IMoneyFlowCategory[] =>
  rows
    .filter((row) => row.type === type)
    .map(({ accountId, categoryId, categoryName, total, count }) => ({
      accountId,
      categoryId,
      name: categoryName,
      amount: total,
      count,
    }))
    .sort(
      (a, b) =>
        b.amount - a.amount ||
        a.accountId.localeCompare(b.accountId) ||
        a.categoryId.localeCompare(b.categoryId)
    );

export const compareBillPayments = (a: IMoneyFlowBillPayment, b: IMoneyFlowBillPayment) => {
  const order =
    a.date.getTime() - b.date.getTime() ||
    b.amount - a.amount ||
    a.accountId.localeCompare(b.accountId);
  if (order !== 0 || a.cardId === b.cardId) return order;
  if (a.cardId === null) return 1;
  if (b.cardId === null) return -1;
  return a.cardId.localeCompare(b.cardId);
};

export const toFlowBillPayments = (
  outflows: IBillPaymentOutflow[],
  cards: Account[],
  bills: BillAmount[]
): IMoneyFlowBillPayment[] => {
  const payments = outflows.map(({ accountId, date, amount }) => {
    const payment: IMoneyFlowBillPayment = {
      accountId,
      date,
      amount,
      cardId: null,
      cardName: null,
      dueDate: null,
    };
    const bill = identifyBill({ amount, date }, cards, bills);
    if (!bill) return payment;
    payment.cardId = bill.card.id;
    payment.cardName = bill.card.name;
    payment.dueDate = bill.dueDate;
    return payment;
  });
  return payments.sort(compareBillPayments);
};

export const toFlowAccounts = (accounts: Account[], movedIds: Set<string>): IMoneyFlowAccount[] =>
  accounts
    .flatMap(({ id, name, type, isActive }) => {
      if (type === 'credit_card' || !movedIds.has(id)) return [];
      return [{ accountId: id, name, type, isActive }];
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.accountId.localeCompare(b.accountId));
