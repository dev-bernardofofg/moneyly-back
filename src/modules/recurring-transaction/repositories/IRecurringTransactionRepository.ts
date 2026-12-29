import type { NewRecurringTransaction, RecurringTransaction } from '@infra/db/schema.types';
import type { PaginationQuery, PaginationResult } from '@core/helpers/pagination.types';
import type { DbExecutor } from '@modules/financial-period';

export interface IRecurringTransactionRepository {
  create(
    data: Omit<NewRecurringTransaction, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<RecurringTransaction>;
  createOnce(
    data: Omit<NewRecurringTransaction, 'id' | 'createdAt' | 'updatedAt'>,
    executor?: DbExecutor
  ): Promise<RecurringTransaction | null>;
  findByIdempotencyKey(userId: string, key: string): Promise<RecurringTransaction | null>;
  findByIdempotencyKeys(userId: string, keys: string[]): Promise<RecurringTransaction[]>;
  findByUserId(userId: string, includeInactive?: boolean): Promise<RecurringTransaction[]>;
  findByUserIdPaginated(
    userId: string,
    pagination: PaginationQuery,
    includeInactive?: boolean
  ): Promise<PaginationResult<RecurringTransaction>>;
  findById(id: string, userId: string): Promise<RecurringTransaction | null>;
  findDueTransactions(now?: Date): Promise<RecurringTransaction[]>;
  update(
    id: string,
    userId: string,
    data: Partial<Omit<NewRecurringTransaction, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>,
    expectedNextExecution?: Date
  ): Promise<RecurringTransaction | null>;
  claimExecution(
    recurring: Pick<
      RecurringTransaction,
      'id' | 'nextExecution' | 'executedInstallments' | 'totalInstallments'
    >,
    nextExecution: Date,
    advanced: number
  ): Promise<boolean>;
  moveToDefaultAccount(userId: string, accountId: string): Promise<void>;
  deactivateById(id: string): Promise<boolean>;
  reactivate(id: string, userId: string, nextExecution: Date): Promise<RecurringTransaction | null>;
  deactivate(id: string, userId: string): Promise<boolean>;
  delete(id: string, userId: string): Promise<boolean>;
  findAllActive(): Promise<RecurringTransaction[]>;
  findUpcomingExpenses(from: Date, to: Date): Promise<RecurringTransaction[]>;
}
