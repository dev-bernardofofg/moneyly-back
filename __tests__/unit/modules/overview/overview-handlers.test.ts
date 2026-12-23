import { getRecentTransactions } from '@modules/overview/helpers/overview-handlers';
import type { TransactionWithCategory } from '@modules/transaction/repositories/transaction.repository';

const tx = (date: string) =>
  ({
    id: 't1',
    type: 'expense',
    amount: 1000,
    date: new Date(date),
    description: null,
    category: { id: 'c1', name: 'Mercado' },
  }) as unknown as TransactionWithCategory;

describe('getRecentTransactions', () => {
  it('formats the date in the Sao Paulo day, not in the server timezone', () => {
    const [item] = getRecentTransactions([tx('2026-12-24T01:30:00.000Z')]);

    expect(item!.date).toBe('23/12/2026');
  });

  it('keeps the day of a business date stored at Sao Paulo midnight', () => {
    const [item] = getRecentTransactions([tx('2026-12-23T03:00:00.000Z')]);

    expect(item!.date).toBe('23/12/2026');
  });
});
