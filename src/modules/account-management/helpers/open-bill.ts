import type { Account, CardOpenBill } from '@infra/db/schema.types';
import { invoiceDueDate } from '@modules/account/helpers/billing-date';
import type { OpenBill } from '../account-management.types';

export const toOpenBill = ({ dueDate, amount, informedAt }: CardOpenBill): OpenBill => ({
  dueDate,
  amount,
  informedAt,
});

// Fatura aberta hoje é a que recebe uma compra feita agora.
export const openBillOf = (
  account: Account,
  today: Date,
  informed: CardOpenBill[]
): OpenBill | null => {
  if (account.type !== 'credit_card') return null;
  const dueDate = invoiceDueDate(today, account.closingDay!, account.dueDay!);
  const row = informed.find(
    (bill) => bill.accountId === account.id && bill.dueDate.getTime() === dueDate.getTime()
  );
  if (!row) return { dueDate, amount: null, informedAt: null };
  return toOpenBill(row);
};
