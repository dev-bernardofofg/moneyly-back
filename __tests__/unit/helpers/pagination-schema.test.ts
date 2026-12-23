import { paginationQuerySchema } from '@core/schemas/pagination.schema';

describe('paginationQuerySchema', () => {
  it('accepts whole page and limit', () => {
    const parsed = paginationQuerySchema.safeParse({ page: '2', limit: '10' });

    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({ page: 2, limit: 10 });
  });

  it.each(['1.25', '2.5'])('rejects the fractional page %s', (page) => {
    const parsed = paginationQuerySchema.safeParse({ page });

    expect(parsed.success).toBe(false);
  });

  it('rejects a fractional limit', () => {
    const parsed = paginationQuerySchema.safeParse({ limit: '10.5' });

    expect(parsed.success).toBe(false);
  });
});
