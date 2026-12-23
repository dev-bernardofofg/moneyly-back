import { sql, type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { db } from '@infra/db';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';

jest.mock('@infra/db', () => ({ db: { select: jest.fn() } }));

const mockQuery = (rows: object[] = []) => {
  const query = {
    from: jest.fn(),
    where: jest.fn(),
    orderBy: jest.fn(),
    limit: jest.fn(),
    offset: jest.fn(),
    then: (resolve: (value: object[]) => unknown) => Promise.resolve(rows).then(resolve),
  };
  for (const step of [query.from, query.where, query.orderBy, query.limit, query.offset]) {
    step.mockReturnValue(query);
  }
  jest.mocked(db.select).mockReturnValue(query as never);
  return query;
};

describe('recurringTransactionRepository paginated order', () => {
  it('breaks next execution ties by id so pages do not repeat or skip rows', async () => {
    const query = mockQuery([{ value: 0 }]);

    await recurringTransactionRepository.findByUserIdPaginated('u', { limit: 10, offset: 10 });

    const order = query.orderBy.mock.calls[0]!.map(
      (column: SQL) => new PgDialect().sqlToQuery(sql`${column}`).sql
    );
    expect(order).toEqual([
      '"recurring_transactions"."next_execution"',
      '"recurring_transactions"."id"',
    ]);
  });
});
