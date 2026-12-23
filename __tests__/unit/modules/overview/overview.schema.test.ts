import { getDashboardOverviewQuerySchema } from '@modules/overview/schemas/overview.schema';

describe('getDashboardOverviewQuerySchema', () => {
  it('only declares the period filter the dashboard honors', () => {
    expect(Object.keys(getDashboardOverviewQuerySchema.shape)).toEqual(['periodId']);
  });

  it('drops a date range sent by an old client instead of failing', () => {
    const parsed = getDashboardOverviewQuerySchema.safeParse({
      startDate: '2026-12-01',
      endDate: '2026-12-15',
    });

    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({});
  });

  it('still rejects a periodId that is not a UUID', () => {
    expect(getDashboardOverviewQuerySchema.safeParse({ periodId: 'abc' }).success).toBe(false);
  });
});
