import { DATE_ONLY_RE, spEndOfDay, spMidnight } from '@core/helpers/dates';
import type { TransactionFilters, TransactionFiltersQuery } from '../transaction.types';

type DateRangeQuery = Pick<TransactionFiltersQuery, 'startDate' | 'endDate'>;

// Data sem hora é dia de São Paulo: o fim do intervalo inclui o dia inteiro (as transações ficam à meia-noite de SP).
export const buildTransactionDateRange = (
  query: DateRangeQuery
): Pick<TransactionFilters, 'startDate' | 'endDate'> => {
  const range: Pick<TransactionFilters, 'startDate' | 'endDate'> = {};
  if (query.startDate) {
    if (DATE_ONLY_RE.test(query.startDate)) range.startDate = spMidnight(query.startDate);
    else range.startDate = new Date(query.startDate);
  }
  if (query.endDate) {
    if (DATE_ONLY_RE.test(query.endDate)) range.endDate = spEndOfDay(query.endDate);
    else range.endDate = new Date(query.endDate);
  }
  return range;
};

export const buildTransactionFilters = (query: TransactionFiltersQuery): TransactionFilters => {
  const filters: TransactionFilters = buildTransactionDateRange(query);
  if (query.category) filters.category = query.category;
  if (query.periodId) filters.periodId = query.periodId;
  if (query.type) filters.type = query.type;
  if (query.accountId) filters.accountId = query.accountId;
  if (query.sort) filters.sort = query.sort;
  return filters;
};
