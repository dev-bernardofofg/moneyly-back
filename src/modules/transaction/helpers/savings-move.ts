import { SAVINGS_DEPOSIT_TITLE, SAVINGS_WITHDRAW_TITLE } from '../transaction.constants';
import type { SavingsDirection, TransactionType } from '../transaction.types';

// Guardar sai da conta e resgatar entra nela: tipo e título têm de concordar.
export const savingsDirectionOf = (
  title: string,
  type: TransactionType
): SavingsDirection | null => {
  if (title === SAVINGS_DEPOSIT_TITLE && type === 'expense') return 'deposit';
  if (title === SAVINGS_WITHDRAW_TITLE && type === 'income') return 'withdraw';
  return null;
};
