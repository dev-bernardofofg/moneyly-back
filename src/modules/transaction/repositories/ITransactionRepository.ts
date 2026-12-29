import type { Account, NewTransaction, Transaction } from '@infra/db/schema.types';
import type { PaginationQuery, PaginationResult } from '@core/helpers/pagination.types';
import type { DbExecutor, DbTransaction } from '@modules/financial-period';
import type { PaymentRow } from '@modules/recurring-transaction';
import type {
  BillingData,
  BillLine,
  IAccountCategoryFlow,
  IAccountCut,
  ImportedOwner,
  ITransactionListRow,
  LinkImportedData,
  PreviousYield,
  TransactionSort,
  TransactionWithCategory,
} from '../transaction.types';

export interface TransactionQueryFilters {
  category?: string;
  startDate?: Date;
  endDate?: Date;
  periodId?: string;
  type?: 'income' | 'expense';
  accountId?: string;
  sort?: TransactionSort;
}

export interface TransactionDateRange {
  startDate: Date;
  endDate: Date;
}

export type ReconcileScope = { billDueDate: Date } | { start: Date; end: Date };

export interface ITransactionRepository {
  create(data: Omit<NewTransaction, 'id' | 'createdAt' | 'updatedAt'>): Promise<Transaction>;
  createOnce(
    data: Omit<NewTransaction, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<Transaction | null>;
  findByIdempotencyKey(userId: string, key: string): Promise<Transaction | null>;
  findByUserIdPaginated(
    userId: string,
    pagination: PaginationQuery,
    filters?: TransactionQueryFilters
  ): Promise<PaginationResult<ITransactionListRow>>;
  findByUserId(userId: string, filters?: TransactionQueryFilters): Promise<ITransactionListRow[]>;
  findByIdAndUserId(id: string, userId: string): Promise<Transaction | null>;
  update(
    id: string,
    userId: string,
    updateData: Partial<Omit<NewTransaction, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>
  ): Promise<Transaction | null>;
  delete(id: string, userId: string, executor?: DbExecutor): Promise<Transaction | null>;
  findAllByUserId(userId: string): Promise<TransactionWithCategory[]>;
  findByPeriodId(userId: string, periodId: string): Promise<TransactionWithCategory[]>;
  findByPeriodIdOrDate(
    userId: string,
    periodId?: string,
    dateRange?: TransactionDateRange
  ): Promise<TransactionWithCategory[]>;
  findByRecurringTransactionId(
    recurringTransactionId: string,
    userId: string
  ): Promise<TransactionWithCategory[]>;
  findImportedOwners(userId: string, externalIds: string[]): Promise<ImportedOwner[]>;
  findImportedYields(
    userId: string,
    accountId: string,
    accountKey: string
  ): Promise<PreviousYield[]>;
  findReconcileCandidates(
    userId: string,
    accountId: string,
    scope: ReconcileScope
  ): Promise<ReconcileCandidateRow[]>;
  linkImported(
    id: string,
    userId: string,
    data: LinkImportedData,
    executor?: DbExecutor
  ): Promise<boolean>;
  findUnlinkedExpensesSince(userId: string, since: Date): Promise<PaymentRow[]>;
  linkToRecurrence(
    id: string,
    userId: string,
    recurringTransactionId: string,
    executor?: DbExecutor
  ): Promise<boolean>;
  findRecentTitleCategories(userId: string, limit: number): Promise<TitleCategory[]>;
  findLinkedSince(userId: string, since: Date): Promise<LinkedTransactionRow[]>;
  findLastLinked(userId: string, recurringIds: string[]): Promise<LastLinkedRow[]>;
  sumCardBillByAccountAndCategory(
    userId: string,
    billDueDate: Date,
    accountIds: string[]
  ): Promise<AccountCategoryTotal[]>;
  findTransferCandidates(
    userId: string,
    excludeAccountId: string,
    start: Date,
    end: Date
  ): Promise<TransferCandidate[]>;
  findTransferCandidateById(
    id: string,
    userId: string,
    executor?: DbExecutor
  ): Promise<TransferCandidateWithAccountType | null>;
  sumByPeriodAndCategory(userId: string, periodIds: string[]): Promise<PeriodCategoryTotal[]>;
  findCategoryRows(userId: string, periodId: string, categoryId: string): Promise<IPlaceRow[]>;
  findFirstCheckingExpenseDate(userId: string, periodId: string): Promise<Date | null>;
  findUsedAccounts(userId: string, periodIds: string[]): Promise<IPeriodAccount[]>;
  sumFlowsInPeriodByCuts(
    userId: string,
    periodId: string,
    cuts: IAccountCut[]
  ): Promise<IAccountFlowRow[]>;
  sumFlowByAccountAndCategory(userId: string, periodId: string): Promise<IAccountCategoryFlow[]>;
  sumSignedSince(userId: string, accountId: string, since: Date): Promise<number>;
  sumCardBillByDue(userId: string, accountIds: string[], from: Date): Promise<CardDueTotal[]>;
  sumCardBillByDueAndCategory(
    userId: string,
    accountId: string,
    from: Date
  ): Promise<IBillCategoryTotal[]>;
  findBillLines(userId: string, accountIds: string[]): Promise<BillLineRow[]>;
  findDatesByAccountId(
    userId: string,
    accountId: string
  ): Promise<Pick<Transaction, 'id' | 'date' | 'billDueDate'>[]>;
  setBilling(
    userId: string,
    ids: string[],
    data: BillingData,
    executor?: DbExecutor
  ): Promise<void>;
  runInTransaction<T>(work: (tx: DbTransaction) => Promise<T>): Promise<T>;
  createManyImported(
    rows: Omit<NewTransaction, 'id' | 'createdAt' | 'updatedAt'>[],
    executor?: DbExecutor
  ): Promise<Transaction[]>;
}

export type ReconcileCandidateRow = Pick<
  Transaction,
  'id' | 'type' | 'amount' | 'date' | 'externalId' | 'recurringTransactionId'
>;
export type TitleCategory = Pick<Transaction, 'title' | 'type' | 'categoryId'>;
export type LinkedTransactionRow = Pick<Transaction, 'recurringTransactionId' | 'date'>;
export type LastLinkedRow = Pick<Transaction, 'recurringTransactionId' | 'date' | 'amount'>;
export type TransferCandidate = Pick<
  Transaction,
  'id' | 'accountId' | 'type' | 'amount' | 'date' | 'externalId'
>;
export type PeriodCategoryTotal = {
  periodId: string;
  type: 'income' | 'expense';
  /** Entrada em cartão é estorno: abate o gasto. */
  accountType: Account['type'];
  categoryId: string;
  categoryName: string;
  total: number;
  count: number;
};
export interface IPlaceRow {
  title: string;
  type: 'income' | 'expense';
  accountType: PeriodCategoryTotal['accountType'];
  amount: number;
}
export interface IPeriodAccount {
  periodId: string;
  accountId: string;
}
export interface IFlowRow {
  type: 'income' | 'expense';
  accountType: PeriodCategoryTotal['accountType'];
  total: number;
}
export interface IAccountFlowRow extends IFlowRow {
  accountId: string;
}
export type CardDueTotal = { accountId: string; due: Date; total: number };
export type BillLineRow = Pick<
  BillLine,
  'accountId' | 'title' | 'amount' | 'categoryId' | 'categoryName'
> & { externalId: string | null; due: Date };
export type AccountCategoryTotal = {
  accountId: string;
  categoryId: string;
  categoryName: string;
  total: number;
};
export interface IBillCategoryTotal {
  due: Date;
  categoryId: string;
  categoryName: string;
  total: number;
}
export type TransferCandidateWithAccountType = TransferCandidate & { accountType: string };
