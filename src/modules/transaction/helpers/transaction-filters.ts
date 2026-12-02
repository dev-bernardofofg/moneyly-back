import type { TransactionFilters, TransactionFiltersQuery } from '../transaction.types';

export const buildTransactionFilters = (query: TransactionFiltersQuery): TransactionFilters => {
  const filters: TransactionFilters = {};
  if (query.category) filters.category = query.category;
  if (query.periodId) filters.periodId = query.periodId;
  if (query.type) filters.type = query.type;
  if (query.accountId) filters.accountId = query.accountId;
  if (query.startDate) filters.startDate = new Date(query.startDate);
  if (query.endDate) filters.endDate = new Date(query.endDate);
  return filters;
};
