import { PaginationHelper } from '@core/helpers/pagination';
import type { PaginationQuery } from '@core/helpers/pagination.types';
import { isUnpostedCategory } from '../helpers/card-unposted';
import { transactionRepository } from '../repositories/transaction.repository';
import type { TransactionFilters, TransactionWithCategory } from '../transaction.types';

export const listTransactionsPaginatedUseCase = async (
  userId: string,
  pagination: PaginationQuery,
  filters: Pick<TransactionFilters, 'category' | 'startDate' | 'endDate'>
) => {
  if (isUnpostedCategory(filters.category)) {
    const page = Math.floor(pagination.offset / pagination.limit) + 1;
    return PaginationHelper.createPaginationResult<TransactionWithCategory>(
      [],
      0,
      page,
      pagination.limit
    );
  }
  return transactionRepository.findByUserIdPaginated(userId, pagination, filters);
};
