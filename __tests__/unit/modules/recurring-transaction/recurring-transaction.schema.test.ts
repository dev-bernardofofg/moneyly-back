import { spMidnightOf } from '@core/helpers/dates';
import { recurringTransactionSchema } from '@modules/recurring-transaction/schemas/recurring-transaction.schema';

const body = {
  type: 'expense',
  title: 'Aluguel',
  amount: 150000,
  categoryId: '11111111-1111-4111-8111-111111111111',
  frequency: 'monthly',
};

const startOf = (startDate: string) => recurringTransactionSchema.safeParse({ ...body, startDate });

describe('recurringTransactionSchema startDate', () => {
  const thisYear = new Date().getUTCFullYear();

  it('reads a calendar day as the São Paulo midnight of that day', () => {
    const parsed = startOf(`${thisYear}-12-20`);

    expect(parsed.success).toBe(true);
    expect(parsed.data?.startDate).toEqual(spMidnightOf(thisYear, 11, 20));
  });

  it('keeps accepting the full ISO date time', () => {
    const parsed = startOf(`${thisYear}-12-20T12:00:00.000Z`);

    expect(parsed.success).toBe(true);
    expect(parsed.data?.startDate).toEqual(new Date(`${thisYear}-12-20T12:00:00.000Z`));
  });

  it.each(['20/12/2026', 'amanhã', '2026-02-30', '2026-12-20T25:00:00Z'])('rejects %s', (value) => {
    expect(startOf(value).success).toBe(false);
  });

  it('allows leaving the start date out', () => {
    const parsed = recurringTransactionSchema.safeParse(body);

    expect(parsed.success).toBe(true);
    expect(parsed.data?.startDate).toBeUndefined();
  });
});
