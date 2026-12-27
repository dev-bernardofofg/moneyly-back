import { desc, eq, gte, lte } from 'drizzle-orm';
import { transactions } from '@infra/db/schema';
import type { TransactionQueryFilters } from '../repositories/ITransactionRepository';
import type { TransactionSort } from '../transaction.types';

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

export const buildTransactionOrder = (sort?: TransactionSort) => {
  if (sort === 'amount') {
    return [desc(transactions.amount), desc(transactions.date), desc(transactions.id)];
  }
  return [desc(transactions.date), desc(transactions.createdAt), desc(transactions.id)];
};
