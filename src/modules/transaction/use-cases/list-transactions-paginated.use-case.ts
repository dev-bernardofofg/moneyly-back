import type { PaginationQuery } from '@core/helpers/pagination.types';
import { transactionRepository } from '../repositories/transaction.repository';
import type { TransactionFilters } from '../transaction.types';

export const listTransactionsPaginatedUseCase = async (
  userId: string,
  pagination: PaginationQuery,
  filters: Pick<TransactionFilters, 'category' | 'startDate' | 'endDate'>
) => {
  return transactionRepository.findByUserIdPaginated(userId, pagination, filters);
};
