import { spMidnight } from '@core/helpers/dates';
import {
  addCadence,
  groupSubscriptionCandidates,
  normalizeTitle,
} from '@modules/subscription/helpers/subscription-detector';

type Tx = Parameters<typeof groupSubscriptionCandidates>[0][number];

const tx = (over: Partial<Tx>): Tx =>
  ({
    id: 't',
    type: 'expense',
    title: 'Spotify',
    amount: 1990,
    description: null,
    date: new Date('2026-01-10'),
    periodId: null,
    recurringTransactionId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    category: { id: 'c1', name: 'Streaming' },
    ...over,
  }) as Tx;

describe('normalizeTitle', () => {
  it('strips accents and trailing numeric suffix', () => {
    expect(normalizeTitle('Spotify 03/12')).toBe('spotify');
    expect(normalizeTitle('Energia Elétrica')).toBe('energia eletrica');
  });
});

describe('groupSubscriptionCandidates', () => {
  it('3 monthly charges same amount → 1 monthly candidate', () => {
    const r = groupSubscriptionCandidates([
      tx({ date: new Date('2026-01-10') }),
      tx({ date: new Date('2026-02-10') }),
      tx({ date: new Date('2026-03-10') }),
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]!.cadence).toBe('monthly');
    expect(r[0]!.occurrences).toBe(3);
    expect(r[0]!.monthlyCost).toBe(1990);
  });

  it('<3 occurrences → empty', () => {
    const r = groupSubscriptionCandidates([
      tx({ date: new Date('2026-01-10') }),
      tx({ date: new Date('2026-02-10') }),
    ]);
    expect(r).toEqual([]);
  });

  it('already modeled as recurring → excluded', () => {
    const r = groupSubscriptionCandidates([
      tx({ date: new Date('2026-01-10'), recurringTransactionId: 'r1' }),
      tx({ date: new Date('2026-02-10'), recurringTransactionId: 'r1' }),
      tx({ date: new Date('2026-03-10'), recurringTransactionId: 'r1' }),
    ]);
    expect(r).toEqual([]);
  });

  it('inconsistent amount (>10%) → does not group', () => {
    const r = groupSubscriptionCandidates([
      tx({ date: new Date('2026-01-10'), amount: 10 }),
      tx({ date: new Date('2026-02-10'), amount: 100 }),
      tx({ date: new Date('2026-03-10'), amount: 10 }),
    ]);
    expect(r).toEqual([]);
  });

  it('irregular cadence → discarded', () => {
    const r = groupSubscriptionCandidates([
      tx({ date: new Date('2026-01-01') }),
      tx({ date: new Date('2026-01-03') }),
      tx({ date: new Date('2026-06-01') }),
    ]);
    expect(r).toEqual([]);
  });
});

describe('groupSubscriptionCandidates with a one-off purchase under the same title', () => {
  const prime = [
    tx({ title: 'Amazon', amount: 1990, date: new Date('2026-01-10') }),
    tx({ title: 'Amazon', amount: 1990, date: new Date('2026-02-10') }),
    tx({ title: 'Amazon', amount: 1990, date: new Date('2026-03-10') }),
  ];

  it('still suggests the subscription when a much larger purchase shares its title', () => {
    const r = groupSubscriptionCandidates([
      ...prime,
      tx({ title: 'Amazon', amount: 15000, date: new Date('2026-02-20') }),
    ]);

    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ averageAmount: 1990, occurrences: 3 });
  });

  it('keeps a price change within the tolerance in the same subscription', () => {
    const r = groupSubscriptionCandidates([
      tx({ title: 'Amazon', amount: 1990, date: new Date('2026-01-10') }),
      tx({ title: 'Amazon', amount: 2090, date: new Date('2026-02-10') }),
      tx({ title: 'Amazon', amount: 2150, date: new Date('2026-03-10') }),
    ]);

    expect(r).toHaveLength(1);
  });
});

describe('groupSubscriptionCandidates with installments', () => {
  const monthly = (title: string) =>
    ['2026-01-10', '2026-02-10', '2026-03-10', '2026-04-10'].map((date) =>
      tx({ title, amount: 7779, date: new Date(date) })
    );

  it.each(['Loja X - Parcela 2/10', 'MLP KaBuM (Parcela 03 de 04)'])(
    'never suggests an installment purchase: %s',
    (title) => {
      expect(groupSubscriptionCandidates(monthly(title))).toEqual([]);
    }
  );
});

describe('addCadence', () => {
  it.each([
    ['2026-03-31', 'monthly', '2026-04-30'],
    ['2026-01-30', 'monthly', '2026-02-28'],
    ['2026-12-15', 'monthly', '2027-01-15'],
    ['2028-02-29', 'yearly', '2029-02-28'],
    ['2026-10-03', 'weekly', '2026-10-10'],
    ['2026-12-28', 'weekly', '2027-01-04'],
  ] as const)('%s + %s = %s', (from, cadence, expected) => {
    expect(addCadence(spMidnight(from), cadence)).toEqual(spMidnight(expected));
  });

  it('gives the next charge of a bill that ran on the 31st on the last day of April', () => {
    const r = groupSubscriptionCandidates(
      ['2026-01-31', '2026-02-28', '2026-03-31'].map((date) =>
        tx({ title: 'Seguro', amount: 5000, date: spMidnight(date) })
      )
    );

    expect(r[0]!.nextEstimatedDate).toBe(spMidnight('2026-04-30').toISOString());
  });
});
