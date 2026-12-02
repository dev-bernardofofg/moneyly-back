import { eq, gte, lte } from 'drizzle-orm';
import { transactions } from '@infra/db/schema';
import type { TransactionQueryFilters } from '../repositories/ITransactionRepository';

export const buildTransactionConditions = (userId: string, filters?: TransactionQueryFilters) => {
  const conditions = [eq(transactions.userId, userId)];
  if (filters?.category) conditions.push(eq(transactions.categoryId, filters.category));
  if (filters?.periodId) conditions.push(eq(transactions.periodId, filters.periodId));
  if (filters?.type) conditions.push(eq(transactions.type, filters.type));
  if (filters?.accountId) conditions.push(eq(transactions.accountId, filters.accountId));
  if (filters?.startDate) conditions.push(gte(transactions.date, filters.startDate));
  if (filters?.endDate) conditions.push(lte(transactions.date, filters.endDate));
  return conditions;
};
