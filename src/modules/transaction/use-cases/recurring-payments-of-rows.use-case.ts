import { spMidnightPlusDays, spParts } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { accountRepository } from '@modules/account';
import {
  isPayableRecurrence,
  matchRecurringPayments,
  materializedOccurrenceKeys,
  PAYMENT_LOOKBACK_DAYS,
  recurringTransactionRepository,
} from '@modules/recurring-transaction';
import type { PaymentRow } from '@modules/recurring-transaction';
import { transactionRepository } from '../repositories/transaction.repository';
import type { ConfirmImportItem } from '../transaction.types';

// Mapa de `externalId` da saída para o id da recorrência que ela paga.
export const recurringPaymentsOf = async (
  userId: string,
  account: Pick<Account, 'id' | 'isDefault'>,
  items: ConfirmImportItem[]
): Promise<Map<string, string>> => {
  const rows: PaymentRow[] = items
    .filter((item) => item.type === 'expense')
    .map(({ externalId, title, amount, date }) => ({
      id: externalId,
      title,
      amount,
      date,
      accountId: account.id,
    }));
  if (rows.length === 0) return new Map();

  const recurrences = await recurringTransactionRepository.findByUserId(userId);
  if (!recurrences.some(isPayableRecurrence)) return new Map();

  const [oldest] = rows.map(({ date }) => date).sort((a, b) => a.getTime() - b.getTime());
  const { year, month, day } = spParts(oldest!);
  const linked = await transactionRepository.findLinkedSince(
    userId,
    spMidnightPlusDays(year, month, day, -PAYMENT_LOOKBACK_DAYS)
  );
  const accounts = await accountRepository.findActiveByUserId(userId);

  let defaultAccountId: string | null = null;
  if (account.isDefault) defaultAccountId = account.id;

  return matchRecurringPayments({
    rows,
    recurrences,
    defaultAccountId,
    activeAccountIds: new Set(accounts.map(({ id }) => id)),
    paidKeys: materializedOccurrenceKeys(linked, recurrences),
  });
};
