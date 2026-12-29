import { sql, type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { spMidnight } from '@core/helpers/dates';
import { db } from '@infra/db';
import { accounts, categories, financialPeriods, transactions } from '@infra/db/schema';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';

jest.mock('@infra/db', () => ({
  db: { select: jest.fn(), selectDistinct: jest.fn(), selectDistinctOn: jest.fn() },
}));

const due = spMidnight('2027-01-05');

// Sem banco: guarda o que a query pediu e devolve as linhas informadas.
const mockQuery = (rows: object[] = []) => {
  const query = {
    from: jest.fn(),
    innerJoin: jest.fn(),
    where: jest.fn(),
    groupBy: jest.fn(),
    orderBy: jest.fn(),
    limit: jest.fn(),
    offset: jest.fn(),
    then: (resolve: (value: object[]) => unknown) => Promise.resolve(rows).then(resolve),
  };
  for (const step of [
    query.from,
    query.innerJoin,
    query.where,
    query.groupBy,
    query.orderBy,
    query.limit,
    query.offset,
  ]) {
    step.mockReturnValue(query);
  }
  jest.mocked(db.select).mockReturnValue(query as never);
  jest.mocked(db.selectDistinct).mockReturnValue(query as never);
  jest.mocked(db.selectDistinctOn).mockReturnValue(query as never);
  return query;
};

const whereOf = (query: ReturnType<typeof mockQuery>) =>
  new PgDialect().sqlToQuery(query.where.mock.calls[0]![0] as SQL);

const joinedTables = (query: ReturnType<typeof mockQuery>) =>
  query.innerJoin.mock.calls.map(([table]) => table);

beforeEach(() => jest.clearAllMocks());

describe('transactionRepository bill reads', () => {
  it('sums one bill by its own column, whatever the period of the row', async () => {
    const query = mockQuery();

    await transactionRepository.sumCardBillByAccountAndCategory('u', due, ['c']);

    const { sql, params } = whereOf(query);
    expect(sql).toContain('"transactions"."bill_due_date" = ');
    expect(sql).not.toContain('period_id');
    expect(params).toContain(due.toISOString());
  });

  it('groups the bills from a due date on by the column, without reading the period', async () => {
    const query = mockQuery([{ accountId: 'c', due, total: '1500' }]);

    const rows = await transactionRepository.sumCardBillByDue('u', ['c'], due);

    expect(rows).toEqual([{ accountId: 'c', due, total: 1500 }]);
    expect(whereOf(query).sql).toContain('"transactions"."bill_due_date" >= ');
    expect(query.groupBy).toHaveBeenCalledWith(transactions.accountId, transactions.billDueDate);
    expect(joinedTables(query)).not.toContain(financialPeriods);
  });

  it('splits the bills of one card from a due date on by category', async () => {
    const query = mockQuery([{ due, categoryId: 'k', categoryName: 'Compras', total: '1500' }]);

    const rows = await transactionRepository.sumCardBillByDueAndCategory('u', 'c', due);

    expect(rows).toEqual([{ due, categoryId: 'k', categoryName: 'Compras', total: 1500 }]);
    const { sql, params } = whereOf(query);
    expect(sql).toContain('"transactions"."user_id" = ');
    expect(sql).toContain('"transactions"."account_id" = ');
    expect(sql).toContain('"transactions"."bill_due_date" >= ');
    expect(params).toEqual(['u', 'c', due.toISOString()]);
    expect(query.groupBy).toHaveBeenCalledWith(
      transactions.billDueDate,
      categories.id,
      categories.name
    );
  });

  it('reads the bill lines that have a bill, without reading the period', async () => {
    const query = mockQuery();

    await transactionRepository.findBillLines('u', ['c']);

    expect(whereOf(query).sql).toContain('"transactions"."bill_due_date" is not null');
    expect(joinedTables(query)).not.toContain(financialPeriods);
  });

  it('takes the reconcile candidates of a bill from the column', async () => {
    const query = mockQuery();

    await transactionRepository.findReconcileCandidates('u', 'c', { billDueDate: due });

    const { sql } = whereOf(query);
    expect(sql).toContain('"transactions"."bill_due_date" = ');
    expect(sql).not.toContain('period_id');
  });
});

const orderOf = (query: ReturnType<typeof mockQuery>) =>
  query.orderBy.mock.calls[0]!.map((column: SQL) => new PgDialect().sqlToQuery(column).sql);

describe('transactionRepository transfer candidates', () => {
  it('keeps a linked expense as a candidate, but not a linked income', async () => {
    const query = mockQuery();

    await transactionRepository.findTransferCandidates('u', 'a', due, due);

    const { sql, params } = whereOf(query);
    expect(sql).toMatch(
      /\("transactions"\."type" = \$\d+ or "transactions"\."recurring_transaction_id" is null\)/
    );
    expect(params).toContain('expense');
  });
});

describe('transactionRepository list order', () => {
  const tieBreakers = [
    '"transactions"."date" desc',
    '"transactions"."created_at" desc',
    '"transactions"."id" desc',
  ];

  it('breaks date ties by creation and id in the paginated list', async () => {
    const query = mockQuery([{ value: 0 }]);

    await transactionRepository.findByUserIdPaginated('u', { limit: 10, offset: 10 });

    expect(orderOf(query)).toEqual(tieBreakers);
  });

  it('orders the paginated list by amount when asked', async () => {
    const query = mockQuery([{ value: 0 }]);

    await transactionRepository.findByUserIdPaginated(
      'u',
      { limit: 10, offset: 0 },
      { sort: 'amount' }
    );

    expect(orderOf(query)).toEqual([
      '"transactions"."amount" desc',
      '"transactions"."date" desc',
      '"transactions"."id" desc',
    ]);
  });

  it('orders the full list by amount when asked', async () => {
    const query = mockQuery();

    await transactionRepository.findByUserId('u', { sort: 'amount' });

    expect(orderOf(query)).toEqual([
      '"transactions"."amount" desc',
      '"transactions"."date" desc',
      '"transactions"."id" desc',
    ]);
  });

  it('breaks date ties by creation and id in the full list', async () => {
    const query = mockQuery();

    await transactionRepository.findByUserId('u');

    expect(orderOf(query)).toEqual(tieBreakers);
  });
});

describe('transactionRepository money flow', () => {
  it('sums the period by account and category, leaving the cards out', async () => {
    const query = mockQuery([
      {
        accountId: 'a',
        type: 'expense',
        categoryId: 'k',
        categoryName: 'Compras',
        total: '1500',
        count: 2,
      },
    ]);

    const rows = await transactionRepository.sumFlowByAccountAndCategory('u', 'p');

    expect(rows).toEqual([
      {
        accountId: 'a',
        type: 'expense',
        categoryId: 'k',
        categoryName: 'Compras',
        total: 1500,
        count: 2,
      },
    ]);
    const { sql, params } = whereOf(query);
    expect(sql).toContain('"transactions"."user_id" = ');
    expect(sql).toContain('"transactions"."period_id" = ');
    expect(sql).toContain('"accounts"."type" <> ');
    expect(params).toEqual(['u', 'p', 'credit_card']);
  });
});

describe('transactionRepository period completeness', () => {
  const first = spMidnight('2026-09-13');

  it('reads the first checking expense of the period', async () => {
    const query = mockQuery([{ date: first }]);

    const date = await transactionRepository.findFirstCheckingExpenseDate('u', 'p');

    expect(date).toEqual(first);
    const columns = jest.mocked(db.select).mock.calls[0]![0] as unknown as { date: SQL };
    expect(Object.keys(columns)).toEqual(['date']);
    expect(new PgDialect().sqlToQuery(columns.date).sql).toBe('min("transactions"."date")');
    const { sql, params } = whereOf(query);
    expect(sql).toContain('"transactions"."user_id" = ');
    expect(sql).toContain('"transactions"."period_id" = ');
    expect(sql).toContain('"transactions"."type" = ');
    expect(sql).toContain('"accounts"."type" = ');
    expect(params).toEqual(['u', 'p', 'expense', 'checking']);
    expect(joinedTables(query)).toContain(accounts);
  });

  it('returns null when the period has no checking expense', async () => {
    mockQuery([{ date: null }]);

    await expect(transactionRepository.findFirstCheckingExpenseDate('u', 'p')).resolves.toBeNull();
  });

  it('lists each account used in each period once', async () => {
    const query = mockQuery([{ periodId: 'p', accountId: 'a' }]);

    const rows = await transactionRepository.findUsedAccounts('u', ['p', 'q']);

    expect(rows).toEqual([{ periodId: 'p', accountId: 'a' }]);
    expect(db.selectDistinct).toHaveBeenCalledTimes(1);
    expect(db.selectDistinct).toHaveBeenCalledWith({
      periodId: transactions.periodId,
      accountId: transactions.accountId,
    });
    const { sql, params } = whereOf(query);
    expect(sql).toContain('"transactions"."user_id" = ');
    expect(sql).toContain('"transactions"."period_id" in ');
    expect(params).toEqual(['u', 'p', 'q']);
  });

  it('does not query the used accounts of no period', async () => {
    await expect(transactionRepository.findUsedAccounts('u', [])).resolves.toEqual([]);
    expect(db.selectDistinct).not.toHaveBeenCalled();
  });
});

describe('transactionRepository.findLastLinked', () => {
  it('does not query without recurrences', async () => {
    const rows = await transactionRepository.findLastLinked('u', []);

    expect(rows).toEqual([]);
    expect(db.selectDistinctOn).not.toHaveBeenCalled();
  });

  it('reads one row per recurrence of the user, the latest first', async () => {
    const query = mockQuery();

    await transactionRepository.findLastLinked('u', ['r1', 'r2']);

    expect(jest.mocked(db.selectDistinctOn).mock.calls[0]![0]).toEqual([
      transactions.recurringTransactionId,
    ]);
    const where = whereOf(query);
    expect(where.sql).toContain('"transactions"."user_id" = ');
    expect(where.sql).toContain('"transactions"."recurring_transaction_id" in ');
    expect(where.params).toEqual(['u', 'r1', 'r2']);
    const order = query.orderBy.mock.calls[0]!.map(
      (part: unknown) => new PgDialect().sqlToQuery(sql`${part}`).sql
    );
    expect(order).toEqual([
      '"transactions"."recurring_transaction_id"',
      '"transactions"."date" desc',
    ]);
  });
});
