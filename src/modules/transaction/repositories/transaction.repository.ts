import {
  and,
  count,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  like,
  lt,
  lte,
  min,
  ne,
  or,
  sql,
  sum,
} from 'drizzle-orm';
import { db } from '@infra/db';
import { accounts, categories, transactions } from '@infra/db/schema';
import type { NewTransaction, Transaction } from '@infra/db/schema.types';
import type { DbExecutor, DbTransaction } from '@modules/financial-period';
import type { PaymentRow } from '@modules/recurring-transaction';
import { PaginationHelper } from '@core/helpers/pagination';
import type { PaginationQuery, PaginationResult } from '@core/helpers/pagination.types';
import {
  BILL_LINE_PREFIXES,
  INSTALLMENT_TITLE_LIKE,
  TRANSACTION_BASE_SELECT,
  TRANSACTION_LIST_SELECT,
} from '../transaction.constants';
import type {
  BillingData,
  IAccountCategoryFlow,
  IAccountCut,
  ITransactionListRow,
  LinkImportedData,
  ImportedOwner,
  PreviousYield,
  TransactionWithCategory,
} from '../transaction.types';
import {
  buildTransactionConditions,
  buildTransactionOrder,
} from '../helpers/transaction-conditions';
import type {
  AccountCategoryTotal,
  BillLineRow,
  CardDueTotal,
  IBillCategoryTotal,
  IAccountFlowRow,
  IPeriodAccount,
  IPlaceRow,
  ITransactionRepository,
  LastLinkedRow,
  LinkedTransactionRow,
  PeriodCategoryTotal,
  ReconcileCandidateRow,
  ReconcileScope,
  TransactionDateRange,
  TransferCandidate,
  TransferCandidateWithAccountType,
  TitleCategory,
  TransactionQueryFilters,
} from './ITransactionRepository';

export const transactionRepository = {
  async create(data: Omit<NewTransaction, 'id' | 'createdAt' | 'updatedAt'>): Promise<Transaction> {
    const [transaction] = await db.insert(transactions).values(data).returning();
    if (!transaction) throw new Error('Falha ao criar transação');
    return transaction;
  },

  // null: outro envio com a mesma chave de idempotência gravou primeiro. Sem chave nunca conflita.
  async createOnce(
    data: Omit<NewTransaction, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<Transaction | null> {
    const [transaction] = await db
      .insert(transactions)
      .values(data)
      .onConflictDoNothing({ target: [transactions.userId, transactions.idempotencyKey] })
      .returning();
    if (!transaction) return null;
    return transaction;
  },

  async findByIdempotencyKey(userId: string, key: string): Promise<Transaction | null> {
    const [transaction] = await db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, userId), eq(transactions.idempotencyKey, key)));
    if (!transaction) return null;
    return transaction;
  },

  async findByUserIdPaginated(
    userId: string,
    pagination: PaginationQuery,
    filters?: TransactionQueryFilters
  ): Promise<PaginationResult<ITransactionListRow>> {
    const conditions = buildTransactionConditions(userId, filters);

    const totalResult = await db
      .select({ value: count() })
      .from(transactions)
      .where(and(...conditions));
    let total = 0;
    const totalRow = totalResult[0];
    if (totalRow) total = totalRow.value;
    const data = await db
      .select(TRANSACTION_LIST_SELECT)
      .from(transactions)
      .innerJoin(categories, eq(transactions.categoryId, categories.id))
      .where(and(...conditions))
      .orderBy(...buildTransactionOrder(filters?.sort))
      .limit(pagination.limit)
      .offset(pagination.offset);

    const page = Math.floor(pagination.offset / pagination.limit) + 1;
    return PaginationHelper.createPaginationResult(data, total, page, pagination.limit);
  },

  async findByUserId(
    userId: string,
    filters?: TransactionQueryFilters
  ): Promise<ITransactionListRow[]> {
    const conditions = buildTransactionConditions(userId, filters);

    return db
      .select(TRANSACTION_LIST_SELECT)
      .from(transactions)
      .innerJoin(categories, eq(transactions.categoryId, categories.id))
      .where(and(...conditions))
      .orderBy(...buildTransactionOrder(filters?.sort));
  },

  async findByIdAndUserId(id: string, userId: string): Promise<Transaction | null> {
    const [transaction] = await db
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)));
    if (!transaction) return null;
    return transaction;
  },

  async update(
    id: string,
    userId: string,
    updateData: Partial<Omit<NewTransaction, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>
  ): Promise<Transaction | null> {
    const [transaction] = await db
      .update(transactions)
      .set({ ...updateData, updatedAt: new Date() })
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
      .returning();
    if (!transaction) return null;
    return transaction;
  },

  async delete(id: string, userId: string, executor: DbExecutor = db): Promise<Transaction | null> {
    const [transaction] = await executor
      .delete(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
      .returning();
    if (!transaction) return null;
    return transaction;
  },

  async findAllByUserId(userId: string): Promise<TransactionWithCategory[]> {
    return db
      .select({ ...TRANSACTION_BASE_SELECT, userId: transactions.userId })
      .from(transactions)
      .innerJoin(categories, eq(transactions.categoryId, categories.id))
      .where(eq(transactions.userId, userId))
      .orderBy(desc(transactions.date));
  },

  async findByPeriodId(userId: string, periodId: string): Promise<TransactionWithCategory[]> {
    return db
      .select(TRANSACTION_BASE_SELECT)
      .from(transactions)
      .innerJoin(categories, eq(transactions.categoryId, categories.id))
      .where(and(eq(transactions.userId, userId), eq(transactions.periodId, periodId)))
      .orderBy(desc(transactions.date));
  },

  async findByRecurringTransactionId(
    recurringTransactionId: string,
    userId: string
  ): Promise<TransactionWithCategory[]> {
    return db
      .select(TRANSACTION_BASE_SELECT)
      .from(transactions)
      .innerJoin(categories, eq(transactions.categoryId, categories.id))
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.recurringTransactionId, recurringTransactionId)
        )
      )
      .orderBy(desc(transactions.date));
  },

  async findByPeriodIdOrDate(
    userId: string,
    periodId?: string,
    dateRange?: TransactionDateRange
  ): Promise<TransactionWithCategory[]> {
    if (periodId) return transactionRepository.findByPeriodId(userId, periodId);
    if (dateRange) return transactionRepository.findByUserId(userId, dateRange);
    return transactionRepository.findAllByUserId(userId);
  },

  async findImportedOwners(userId: string, externalIds: string[]): Promise<ImportedOwner[]> {
    if (externalIds.length === 0) return [];
    const rows = await db
      .select({ externalId: transactions.externalId, accountId: transactions.accountId })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), inArray(transactions.externalId, externalIds)));
    return rows.map((row) => ({ externalId: row.externalId!, accountId: row.accountId }));
  },

  async findImportedYields(
    userId: string,
    accountId: string,
    accountKey: string
  ): Promise<PreviousYield[]> {
    const rows = await db
      .select({ externalId: transactions.externalId, amount: transactions.amount })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.accountId, accountId),
          like(transactions.externalId, `${accountKey}:rendimento:%`)
        )
      );
    return rows.map((row) => ({ externalId: row.externalId!, amount: row.amount }));
  },

  async findReconcileCandidates(
    userId: string,
    accountId: string,
    scope: ReconcileScope
  ): Promise<ReconcileCandidateRow[]> {
    const conditions = [eq(transactions.userId, userId), eq(transactions.accountId, accountId)];
    if ('billDueDate' in scope) {
      conditions.push(eq(transactions.billDueDate, scope.billDueDate));
    } else {
      conditions.push(gte(transactions.date, scope.start), lte(transactions.date, scope.end));
    }

    return db
      .select({
        id: transactions.id,
        type: transactions.type,
        amount: transactions.amount,
        date: transactions.date,
        externalId: transactions.externalId,
        recurringTransactionId: transactions.recurringTransactionId,
      })
      .from(transactions)
      .where(and(...conditions));
  },

  async linkImported(
    id: string,
    userId: string,
    data: LinkImportedData,
    executor: DbExecutor = db
  ): Promise<boolean> {
    const rows = await executor
      .update(transactions)
      .set({ ...data, updatedAt: new Date() })
      .where(
        and(
          eq(transactions.id, id),
          eq(transactions.userId, userId),
          isNull(transactions.externalId)
        )
      )
      .returning({ id: transactions.id });
    return rows.length > 0;
  },

  async findUnlinkedExpensesSince(userId: string, since: Date): Promise<PaymentRow[]> {
    return db
      .select({
        id: transactions.id,
        title: transactions.title,
        amount: transactions.amount,
        date: transactions.date,
        accountId: transactions.accountId,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.type, 'expense'),
          isNull(transactions.recurringTransactionId),
          gte(transactions.date, since)
        )
      );
  },

  async linkToRecurrence(
    id: string,
    userId: string,
    recurringTransactionId: string,
    executor: DbExecutor = db
  ): Promise<boolean> {
    const rows = await executor
      .update(transactions)
      .set({ recurringTransactionId, updatedAt: new Date() })
      .where(
        and(
          eq(transactions.id, id),
          eq(transactions.userId, userId),
          isNull(transactions.recurringTransactionId)
        )
      )
      .returning({ id: transactions.id });
    return rows.length > 0;
  },

  async findRecentTitleCategories(userId: string, limit: number): Promise<TitleCategory[]> {
    return db
      .select({
        title: transactions.title,
        type: transactions.type,
        categoryId: transactions.categoryId,
      })
      .from(transactions)
      .where(eq(transactions.userId, userId))
      .orderBy(desc(transactions.date))
      .limit(limit);
  },

  async findLinkedSince(userId: string, since: Date): Promise<LinkedTransactionRow[]> {
    return db
      .select({
        recurringTransactionId: transactions.recurringTransactionId,
        date: transactions.date,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          isNotNull(transactions.recurringTransactionId),
          gte(transactions.date, since)
        )
      );
  },

  async findLastLinked(userId: string, recurringIds: string[]): Promise<LastLinkedRow[]> {
    if (recurringIds.length === 0) return [];
    return db
      .selectDistinctOn([transactions.recurringTransactionId], {
        recurringTransactionId: transactions.recurringTransactionId,
        date: transactions.date,
        amount: transactions.amount,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          inArray(transactions.recurringTransactionId, recurringIds)
        )
      )
      .orderBy(transactions.recurringTransactionId, desc(transactions.date));
  },

  async sumCardBillByAccountAndCategory(
    userId: string,
    billDueDate: Date,
    accountIds: string[]
  ): Promise<AccountCategoryTotal[]> {
    if (accountIds.length === 0) return [];
    const rows = await db
      .select({
        accountId: transactions.accountId,
        categoryId: categories.id,
        categoryName: categories.name,
        total: sql<string>`sum(case when ${transactions.type} = 'expense' then ${transactions.amount} else -${transactions.amount} end)`,
      })
      .from(transactions)
      .innerJoin(categories, eq(transactions.categoryId, categories.id))
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.billDueDate, billDueDate),
          inArray(transactions.accountId, accountIds)
        )
      )
      .groupBy(transactions.accountId, categories.id, categories.name);
    return rows.map((row) => ({ ...row, total: Number(row.total) }));
  },

  async findTransferCandidates(
    userId: string,
    excludeAccountId: string,
    start: Date,
    end: Date
  ): Promise<TransferCandidate[]> {
    return db
      .select({
        id: transactions.id,
        accountId: transactions.accountId,
        type: transactions.type,
        amount: transactions.amount,
        date: transactions.date,
        externalId: transactions.externalId,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .where(
        and(
          eq(transactions.userId, userId),
          eq(accounts.type, 'checking'),
          ne(transactions.accountId, excludeAccountId),
          // Saída ligada (conta paga) ainda pode ser transferência; entrada ligada é o salário.
          or(eq(transactions.type, 'expense'), isNull(transactions.recurringTransactionId)),
          gte(transactions.date, start),
          lte(transactions.date, end)
        )
      );
  },

  async findTransferCandidateById(
    id: string,
    userId: string,
    executor: DbExecutor = db
  ): Promise<TransferCandidateWithAccountType | null> {
    const [row] = await executor
      .select({
        id: transactions.id,
        accountId: transactions.accountId,
        type: transactions.type,
        amount: transactions.amount,
        date: transactions.date,
        externalId: transactions.externalId,
        accountType: accounts.type,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)));
    if (!row) return null;
    return row;
  },

  async sumByPeriodAndCategory(
    userId: string,
    periodIds: string[]
  ): Promise<PeriodCategoryTotal[]> {
    if (periodIds.length === 0) return [];
    const rows = await db
      .select({
        periodId: transactions.periodId,
        type: transactions.type,
        accountType: accounts.type,
        categoryId: categories.id,
        categoryName: categories.name,
        total: sum(transactions.amount),
        count: count(),
      })
      .from(transactions)
      .innerJoin(categories, eq(transactions.categoryId, categories.id))
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .where(and(eq(transactions.userId, userId), inArray(transactions.periodId, periodIds)))
      .groupBy(
        transactions.periodId,
        transactions.type,
        accounts.type,
        categories.id,
        categories.name
      );
    return rows.map((row) => ({ ...row, periodId: row.periodId!, total: Number(row.total) }));
  },

  async findCategoryRows(
    userId: string,
    periodId: string,
    categoryId: string
  ): Promise<IPlaceRow[]> {
    const conditions = buildTransactionConditions(userId, { periodId, category: categoryId });
    return db
      .select({
        title: transactions.title,
        type: transactions.type,
        accountType: accounts.type,
        amount: transactions.amount,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .where(and(...conditions))
      .orderBy(...buildTransactionOrder());
  },

  async findFirstCheckingExpenseDate(userId: string, periodId: string): Promise<Date | null> {
    const [row] = await db
      .select({ date: min(transactions.date) })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.periodId, periodId),
          eq(transactions.type, 'expense'),
          eq(accounts.type, 'checking')
        )
      );
    if (!row) return null;
    return row.date;
  },

  async findUsedAccounts(userId: string, periodIds: string[]): Promise<IPeriodAccount[]> {
    if (periodIds.length === 0) return [];
    const rows = await db
      .selectDistinct({ periodId: transactions.periodId, accountId: transactions.accountId })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), inArray(transactions.periodId, periodIds)));
    return rows.map((row) => ({ ...row, periodId: row.periodId! }));
  },

  async sumFlowsInPeriodByCuts(
    userId: string,
    periodId: string,
    cuts: IAccountCut[]
  ): Promise<IAccountFlowRow[]> {
    // or() vazio some do where e a soma levaria o período inteiro.
    if (cuts.length === 0) return [];
    const beforeCut = cuts.map(({ accountId, before }) =>
      and(eq(transactions.accountId, accountId), lt(transactions.date, before))
    );
    const rows = await db
      .select({
        accountId: transactions.accountId,
        type: transactions.type,
        accountType: accounts.type,
        total: sum(transactions.amount),
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .where(
        and(eq(transactions.userId, userId), eq(transactions.periodId, periodId), or(...beforeCut))
      )
      .groupBy(transactions.accountId, transactions.type, accounts.type);
    return rows.map((row) => ({ ...row, total: Number(row.total) }));
  },

  // Cartão fica de fora: o gasto dele entra no fluxo como fatura paga.
  async sumFlowByAccountAndCategory(
    userId: string,
    periodId: string
  ): Promise<IAccountCategoryFlow[]> {
    const rows = await db
      .select({
        accountId: transactions.accountId,
        type: transactions.type,
        categoryId: categories.id,
        categoryName: categories.name,
        total: sum(transactions.amount),
        count: count(),
      })
      .from(transactions)
      .innerJoin(categories, eq(transactions.categoryId, categories.id))
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.periodId, periodId),
          ne(accounts.type, 'credit_card')
        )
      )
      .groupBy(transactions.accountId, transactions.type, categories.id, categories.name);
    return rows.map((row) => ({ ...row, total: Number(row.total) }));
  },

  async sumSignedSince(userId: string, accountId: string, since: Date): Promise<number> {
    const [row] = await db
      .select({
        total: sql<string>`coalesce(sum(case when ${transactions.type} = 'income' then ${transactions.amount} else -${transactions.amount} end), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.accountId, accountId),
          gt(transactions.date, since)
        )
      );
    if (!row) return 0;
    return Number(row.total);
  },

  async sumCardBillByDue(
    userId: string,
    accountIds: string[],
    from: Date
  ): Promise<CardDueTotal[]> {
    if (accountIds.length === 0) return [];
    const rows = await db
      .select({
        accountId: transactions.accountId,
        due: transactions.billDueDate,
        total: sql<string>`sum(case when ${transactions.type} = 'expense' then ${transactions.amount} else -${transactions.amount} end)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          inArray(transactions.accountId, accountIds),
          gte(transactions.billDueDate, from)
        )
      )
      .groupBy(transactions.accountId, transactions.billDueDate);
    return rows.map((row) => ({ ...row, due: row.due!, total: Number(row.total) }));
  },

  async sumCardBillByDueAndCategory(
    userId: string,
    accountId: string,
    from: Date
  ): Promise<IBillCategoryTotal[]> {
    const rows = await db
      .select({
        due: transactions.billDueDate,
        categoryId: categories.id,
        categoryName: categories.name,
        total: sql<string>`sum(case when ${transactions.type} = 'expense' then ${transactions.amount} else -${transactions.amount} end)`,
      })
      .from(transactions)
      .innerJoin(categories, eq(transactions.categoryId, categories.id))
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.accountId, accountId),
          gte(transactions.billDueDate, from)
        )
      )
      .groupBy(transactions.billDueDate, categories.id, categories.name);
    return rows.map((row) => ({ ...row, due: row.due!, total: Number(row.total) }));
  },

  async findBillLines(userId: string, accountIds: string[]): Promise<BillLineRow[]> {
    if (accountIds.length === 0) return [];
    const rows = await db
      .select({
        accountId: transactions.accountId,
        externalId: transactions.externalId,
        title: transactions.title,
        amount: transactions.amount,
        categoryId: categories.id,
        categoryName: categories.name,
        due: transactions.billDueDate,
      })
      .from(transactions)
      .innerJoin(categories, eq(transactions.categoryId, categories.id))
      .where(
        and(
          eq(transactions.userId, userId),
          inArray(transactions.accountId, accountIds),
          isNotNull(transactions.billDueDate),
          // Estorno com marca de parcela não é compra a projetar.
          eq(transactions.type, 'expense'),
          // Fatura em PDF vem inteira (define a última fatura); do resto, só o que pode ser parcela.
          or(
            ...BILL_LINE_PREFIXES.map((prefix) => like(transactions.externalId, `${prefix}%`)),
            ilike(transactions.title, INSTALLMENT_TITLE_LIKE)
          )
        )
      );
    return rows.map((row) => ({ ...row, due: row.due! }));
  },

  async findDatesByAccountId(
    userId: string,
    accountId: string
  ): Promise<Pick<Transaction, 'id' | 'date' | 'billDueDate'>[]> {
    return db
      .select({
        id: transactions.id,
        date: transactions.date,
        billDueDate: transactions.billDueDate,
      })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), eq(transactions.accountId, accountId)));
  },

  async setBilling(
    userId: string,
    ids: string[],
    data: BillingData,
    executor: DbExecutor = db
  ): Promise<void> {
    if (ids.length === 0) return;
    await executor
      .update(transactions)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(transactions.userId, userId), inArray(transactions.id, ids)));
  },

  async runInTransaction<T>(work: (tx: DbTransaction) => Promise<T>): Promise<T> {
    return db.transaction(work);
  },

  async createManyImported(
    rows: Omit<NewTransaction, 'id' | 'createdAt' | 'updatedAt'>[],
    executor: DbExecutor = db
  ): Promise<Transaction[]> {
    if (rows.length === 0) return [];
    return executor
      .insert(transactions)
      .values(rows)
      .onConflictDoNothing({ target: [transactions.userId, transactions.externalId] })
      .returning();
  },
} satisfies ITransactionRepository;

export type { ITransactionRepository, TransactionWithCategory };
