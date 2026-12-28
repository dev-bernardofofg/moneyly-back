import { transactionSchema } from '@modules/transaction/schemas/transaction.schema';

const base = {
  type: 'expense' as const,
  title: 'Coffee',
  amount: 500,
  category: '11111111-1111-4111-8111-111111111111',
};

const parseDateAt = (now: string, date: string) => {
  jest.useFakeTimers({ now: new Date(now) });
  return transactionSchema.safeParse({ ...base, date });
};

afterEach(() => jest.useRealTimers());

describe('transactionSchema date', () => {
  it('rejects tomorrow in Sao Paulo even when UTC is already tomorrow', () => {
    const result = parseDateAt('2026-12-19T01:00:00.000Z', '2026-12-19');

    expect(result.success).toBe(false);
  });

  it('accepts today in Sao Paulo late at night', () => {
    const result = parseDateAt('2026-12-19T01:00:00.000Z', '2026-12-18');

    expect(result.success).toBe(true);
  });

  it('accepts today in Sao Paulo right after midnight there', () => {
    const result = parseDateAt('2026-12-19T03:10:00.000Z', '2026-12-19');

    expect(result.success).toBe(true);
  });

  it('rejects an invalid date without throwing', () => {
    const result = parseDateAt('2026-12-19T12:00:00.000Z', 'not-a-date');

    expect(result.success).toBe(false);
  });
});

describe('transactionSchema tags', () => {
  const parseTags = (tags: unknown) => transactionSchema.safeParse({ ...base, tags });

  it('lowercases, trims and removes repeated tags', () => {
    expect(parseTags([' Viagem ', 'viagem', 'REEMBOLSO']).data?.tags).toEqual([
      'viagem',
      'reembolso',
    ]);
  });

  it('keeps absent apart from empty', () => {
    expect(parseTags(undefined).data).not.toHaveProperty('tags', []);
    expect(parseTags([]).data?.tags).toEqual([]);
  });

  it.each([
    ['more than 5 tags', ['a', 'b', 'c', 'd', 'e', 'f']],
    ['a tag over 20 characters', ['a'.repeat(21)]],
    ['a blank tag', ['  ']],
    ['a text instead of a list', 'viagem'],
  ])('rejects %s', (_, tags) => {
    expect(parseTags(tags).success).toBe(false);
  });

  it('accepts 5 tags of 20 characters', () => {
    const tags = ['a', 'b', 'c', 'd', 'e'].map((letter) => letter.repeat(20));

    expect(parseTags(tags).data?.tags).toEqual(tags);
  });
});
