import { PaginationHelper } from '@core/helpers/pagination';
import type { PaginationParams } from '@core/helpers/pagination.types';
import { recurringTransactionRepository } from '../repositories/recurring-transaction.repository';

export const listRecurringTransactionsUseCase = async (
  userId: string,
  pagination: PaginationParams,
  includeInactive = false
) => {
  const paginationQuery = PaginationHelper.validateAndParse(pagination);
  return recurringTransactionRepository.findByUserIdPaginated(
    userId,
    paginationQuery,
    includeInactive
  );
};
