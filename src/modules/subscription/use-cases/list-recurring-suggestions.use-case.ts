import { spMidnight } from '@core/helpers/dates';
import { accountRepository, resolveAccountId } from '@modules/account';
import { recurringTransactionRepository } from '@modules/recurring-transaction';
import { transactionRepository } from '@modules/transaction';
import { moveToActiveAccount } from '../helpers/active-account';
import { suggestRecurrences } from '../helpers/recurring-suggestions';
import type { RecurringSuggestion } from '../subscription.types';

export const listRecurringSuggestionsUseCase = async (
  userId: string
): Promise<RecurringSuggestion[]> => {
  const [transactions, recurrences, accounts, defaultAccountId] = await Promise.all([
    transactionRepository.findByUserId(userId),
    recurringTransactionRepository.findByUserId(userId, true),
    accountRepository.findActiveByUserId(userId),
    resolveAccountId(userId),
  ]);
  const today = spMidnight(new Date());
  const suggestions = suggestRecurrences({ transactions, recurrences, accounts, today });
  return moveToActiveAccount(suggestions, accounts, defaultAccountId);
};
