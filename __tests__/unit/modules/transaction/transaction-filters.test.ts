import { buildTransactionDateRange } from '@modules/transaction/helpers/transaction-filters';

describe('buildTransactionDateRange', () => {
  it('reads a date-only startDate as the start of that day in Sao Paulo', () => {
    const { startDate } = buildTransactionDateRange({ startDate: '2026-12-01' });

    expect(startDate).toEqual(new Date('2026-12-01T03:00:00.000Z'));
  });

  it('reads a date-only endDate as the end of that day in Sao Paulo', () => {
    const { endDate } = buildTransactionDateRange({ endDate: '2026-12-31' });

    expect(endDate).toEqual(new Date('2027-01-01T02:59:59.999Z'));
  });

  it('keeps a transaction stored at Sao Paulo midnight on the last day inside the range', () => {
    const { endDate } = buildTransactionDateRange({ endDate: '2026-12-31' });
    const lastDayTransaction = new Date('2026-12-31T03:00:00.000Z');

    expect(lastDayTransaction.getTime()).toBeLessThanOrEqual(endDate!.getTime());
  });

  it('keeps a full timestamp as the exact instant given', () => {
    const range = buildTransactionDateRange({
      startDate: '2026-12-01T10:00:00.000Z',
      endDate: '2026-12-31T10:00:00.000Z',
    });

    expect(range).toEqual({
      startDate: new Date('2026-12-01T10:00:00.000Z'),
      endDate: new Date('2026-12-31T10:00:00.000Z'),
    });
  });

  it('returns no bounds when none is given', () => {
    expect(buildTransactionDateRange({})).toEqual({});
  });
});

describe('buildTransactionFilters', () => {
  it('applies the same day bounds to the list filters', async () => {
    const { buildTransactionFilters } =
      await import('@modules/transaction/helpers/transaction-filters');

    const filters = buildTransactionFilters({ startDate: '2026-12-01', endDate: '2026-12-31' });

    expect(filters.startDate).toEqual(new Date('2026-12-01T03:00:00.000Z'));
    expect(filters.endDate).toEqual(new Date('2027-01-01T02:59:59.999Z'));
  });

  it('leaves the sort out, so the export never receives it', async () => {
    const { buildTransactionFilters } =
      await import('@modules/transaction/helpers/transaction-filters');

    expect(buildTransactionFilters({ sort: 'amount' })).toEqual({});
  });
});
