import type { Transaction } from '@infra/db/schema.types';
import type { PaymentRow } from '@modules/recurring-transaction';
import type { ConfirmImportItem } from '../transaction.types';

export const newPaymentRows = (items: ConfirmImportItem[], accountId: string): PaymentRow[] =>
  items
    .filter((item) => item.type === 'expense')
    .map(({ externalId, title, amount, date }) => ({
      id: externalId,
      title,
      amount,
      date,
      accountId,
    }));

// Lançamento digitado que a linha confirma: vale a data dele e o valor do extrato. Entra com os
// dois títulos, porque a recorrência pode ter o nome digitado ou o do banco.
export const confirmedPaymentRows = (
  item: ConfirmImportItem,
  existing: Transaction
): PaymentRow[] => {
  if (existing.type !== 'expense' || existing.recurringTransactionId) return [];
  const row = {
    id: existing.id,
    amount: item.amount,
    date: existing.date,
    accountId: existing.accountId!,
  };
  return [
    { ...row, title: existing.title },
    { ...row, title: item.title },
  ];
};
