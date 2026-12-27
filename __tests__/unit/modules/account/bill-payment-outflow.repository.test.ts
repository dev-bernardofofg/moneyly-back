import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { spMidnight } from '@core/helpers/dates';
import { db } from '@infra/db';
import { billPaymentOutflowRepository } from '@modules/account/repositories/bill-payment-outflow.repository';

jest.mock('@infra/db', () => ({ db: { select: jest.fn() } }));

describe('billPaymentOutflowRepository.findInRange', () => {
  it('reads the payments of the user from the start up to before the end', async () => {
    const query = { from: jest.fn(), where: jest.fn(), orderBy: jest.fn() };
    query.from.mockReturnValue(query);
    query.where.mockReturnValue(query);
    query.orderBy.mockResolvedValue([]);
    jest.mocked(db.select).mockReturnValue(query as never);
    const start = spMidnight('2026-12-05');
    const end = spMidnight('2027-01-05');

    await billPaymentOutflowRepository.findInRange('u', start, end);

    const { sql, params } = new PgDialect().sqlToQuery(query.where.mock.calls[0]![0] as SQL);
    expect(sql).toContain('"bill_payment_outflows"."user_id" = ');
    expect(sql).toContain('"bill_payment_outflows"."date" >= ');
    expect(sql).toContain('"bill_payment_outflows"."date" < ');
    expect(params).toEqual(['u', start.toISOString(), end.toISOString()]);
  });
});

describe('billPaymentOutflowRepository.findReconcileCandidates', () => {
  it('reads only the payments that left the given account', async () => {
    const query = { from: jest.fn(), where: jest.fn() };
    query.from.mockReturnValue(query);
    query.where.mockResolvedValue([]);
    jest.mocked(db.select).mockReturnValue(query as never);
    const start = spMidnight('2026-12-05');
    const end = spMidnight('2026-12-12');

    await billPaymentOutflowRepository.findReconcileCandidates('u', 'a', { start, end });

    const { sql, params } = new PgDialect().sqlToQuery(query.where.mock.calls[0]![0] as SQL);
    expect(sql).toContain('"bill_payment_outflows"."account_id" = ');
    expect(params).toEqual(['u', 'a', start.toISOString(), end.toISOString()]);
  });
});
