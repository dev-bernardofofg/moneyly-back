import { recurringTransactionRepository } from '@modules/recurring-transaction';
import { transactionRepository } from '@modules/transaction';
import { requireUser } from '@modules/user';
import {
  excludeActiveRecurring,
  groupSubscriptionCandidates,
} from '../helpers/subscription-detector';
import type { SubscriptionCandidate } from '../subscription.types';

export const detectSubscriptionsUseCase = async (
  userId: string
): Promise<SubscriptionCandidate[]> => {
  await requireUser(userId);
  const [transactions, activeRecurring] = await Promise.all([
    transactionRepository.findAllByUserId(userId),
    recurringTransactionRepository.findByUserId(userId),
  ]);
  return excludeActiveRecurring(groupSubscriptionCandidates(transactions), activeRecurring);
};
