import { PaginationHelper } from '@core/helpers/pagination';
import type { PaginationParams } from '@core/helpers/pagination.types';
import { transactionRepository } from '@modules/transaction';
import { withLastPayment } from '../helpers/last-payment';
import { recurringTransactionRepository } from '../repositories/recurring-transaction.repository';

export const listRecurringTransactionsUseCase = async (
  userId: string,
  pagination: PaginationParams,
  includeInactive = false
) => {
  const paginationQuery = PaginationHelper.validateAndParse(pagination);
  const page = await recurringTransactionRepository.findByUserIdPaginated(
    userId,
    paginationQuery,
    includeInactive
  );
  const ids = page.data.map(({ id }) => id);
  const rows = await transactionRepository.findLastLinked(userId, ids);
  return { data: withLastPayment(page.data, rows), pagination: page.pagination };
};
