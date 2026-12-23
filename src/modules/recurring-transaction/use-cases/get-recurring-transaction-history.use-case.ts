import { transactionRepository } from '@modules/transaction';

export const getRecurringTransactionHistoryUseCase = async (id: string, userId: string) => {
  return transactionRepository.findByRecurringTransactionId(id, userId);
};
