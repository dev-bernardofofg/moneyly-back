import { sumAmounts } from '@core/helpers/amount';
import type { CardOpenBillValue } from '@modules/account';
import type { ImportedBillPayment } from '../transaction.types';

/**
 * Saldo da fatura anterior cobrado nesta: não é compra, então a soma das linhas fica abaixo do que
 * se deve. Guarda o total do arquivo e quanto dele veio da anterior.
 */
export const carriedBillOf = (
  bill: Omit<CardOpenBillValue, 'amount' | 'carriedAmount'>,
  billTotal: number | undefined,
  billPayments: Pick<ImportedBillPayment, 'type' | 'amount'>[]
): CardOpenBillValue[] => {
  const carriedAmount = sumAmounts(billPayments.filter(({ type }) => type === 'expense'));
  if (billTotal === undefined || carriedAmount === 0) return [];
  return [{ ...bill, amount: billTotal, carriedAmount }];
};
