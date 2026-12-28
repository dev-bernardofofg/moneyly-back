import { spMidnight } from '@core/helpers/dates';
import { buildPeriodInsights } from '@modules/overview/helpers/period-insights';
import type { BuildPeriodInsightsInput } from '@modules/overview/overview.types';
import type { PeriodCategoryTotal } from '@modules/transaction/repositories/ITransactionRepository';

const period = (id: string, month: number) => ({
  id,
  startDate: new Date(Date.UTC(2026, month, 5, 3)),
  endDate: new Date(Date.UTC(2026, month + 1, 5, 2, 59, 59)),
  label: id,
  comparable: true,
  dataThrough: null,
  isOpen: false,
});

const row = (
  periodId: string,
  type: 'income' | 'expense',
  categoryId: string,
  total: number,
  accountType: PeriodCategoryTotal['accountType'] = 'checking'
): PeriodCategoryTotal => ({
  periodId,
  type,
  accountType,
  categoryId,
  categoryName: categoryId,
  total,
  count: 1,
});

const unpostedRow = (periodId: string, categoryId: string, total: number) => ({
  ...row(periodId, 'expense', categoryId, total, 'credit_card'),
  count: 0,
});

// Por padrão, a média é de todos os períodos com movimento antes do selecionado.
const build = ({
  averageIds = ['p1', 'p2'],
  unposted = [],
  upcomingExpense,
  ...input
}: Omit<BuildPeriodInsightsInput, 'averageIds' | 'unposted' | 'upcoming'> &
  Partial<Pick<BuildPeriodInsightsInput, 'averageIds' | 'unposted'>> & {
    upcomingExpense: number;
  }) => {
  const upcoming = new Map<string, number>();
  if (input.isOpen) upcoming.set(input.selectedId, upcomingExpense);
  return buildPeriodInsights({ ...input, averageIds, unposted, upcoming });
};

// p0 sem movimento (antes do usuário começar), p1 e p2 com histórico, p3 selecionado.
const periods = [period('p0', 5), period('p1', 6), period('p2', 7), period('p3', 8)];
const totals = [
  row('p1', 'income', 'salario', 500000),
  row('p1', 'expense', 'mercado', 80000),
  row('p1', 'expense', 'lazer', 20000),
  row('p2', 'income', 'salario', 500000),
  row('p2', 'expense', 'mercado', 120000),
  row('p2', 'expense', 'lazer', 20000),
  row('p3', 'income', 'salario', 500000),
  row('p3', 'expense', 'mercado', 150000),
  row('p3', 'expense', 'farmacia', 10000),
];

describe('buildPeriodInsights', () => {
  it('averages only the periods it is given', () => {
    const r = build({
      periods,
      selectedId: 'p3',
      totals,
      upcomingExpense: 0,
      isOpen: false,
    });

    expect(r.spending).toMatchObject({
      income: 500000,
      expense: 160000,
      projectedExpense: 160000,
      averageExpense: 120000, // (100000 + 140000) / 2, p0 fica de fora
      deltaPct: 33.3,
      signal: 'up',
      periodsCompared: 2,
    });
  });

  it('takes a card refund off the expense and its category, not as income', () => {
    const r = build({
      periods,
      selectedId: 'p3',
      totals: [...totals, row('p3', 'income', 'mercado', 50000, 'credit_card')],
      upcomingExpense: 0,
      isOpen: false,
    });

    expect(r.spending).toMatchObject({ income: 500000, expense: 110000 });
    expect(r.categories.find((c) => c.categoryId === 'mercado')).toMatchObject({ amount: 100000 });
  });

  it('adds the upcoming bills to the projection only while the period is open', () => {
    const open = build({
      periods,
      selectedId: 'p3',
      totals,
      upcomingExpense: 30000,
      isOpen: true,
    });
    const closed = build({
      periods,
      selectedId: 'p3',
      totals,
      upcomingExpense: 30000,
      isOpen: false,
    });

    expect(open.spending).toMatchObject({ upcomingExpense: 30000, projectedExpense: 190000 });
    expect(open.history.at(-1)).toMatchObject({ expense: 160000, projectedExpense: 190000 });
    expect(closed.spending).toMatchObject({ upcomingExpense: 0, projectedExpense: 160000 });
  });

  it('lists where the money went, biggest first, against each category average', () => {
    const r = build({
      periods,
      selectedId: 'p3',
      totals,
      upcomingExpense: 0,
      isOpen: false,
    });

    expect(r.categories).toEqual([
      {
        categoryId: 'mercado',
        name: 'mercado',
        amount: 150000,
        share: 93.8,
        averageAmount: 100000,
        deltaPct: 50,
        signal: 'up',
      },
      {
        categoryId: 'farmacia',
        name: 'farmacia',
        amount: 10000,
        share: 6.3,
        averageAmount: 0,
        deltaPct: null,
        signal: 'stable',
      },
    ]);
  });

  it('has no comparison without previous history', () => {
    const r = build({
      periods: [period('p3', 8)],
      averageIds: [],
      selectedId: 'p3',
      totals: totals.filter((total) => total.periodId === 'p3'),
      upcomingExpense: 0,
      isOpen: false,
    });

    expect(r.spending).toMatchObject({ averageExpense: null, deltaPct: null, periodsCompared: 0 });
    expect(r.categories[0]).toMatchObject({ averageAmount: null, deltaPct: null });
    expect(r.history).toHaveLength(1);
  });

  it('keeps the shares at 100% when a category has a net refund', () => {
    const r = build({
      periods: [period('p3', 8)],
      averageIds: [],
      selectedId: 'p3',
      totals: [
        row('p3', 'expense', 'compras', 10000, 'credit_card'),
        row('p3', 'income', 'restaurante', 5000, 'credit_card'),
      ],
      upcomingExpense: 0,
      isOpen: false,
    });

    expect(r.spending.expense).toBe(5000);
    expect(r.categories).toHaveLength(1);
    expect(r.categories[0]).toMatchObject({ categoryId: 'compras', amount: 10000, share: 100 });
  });

  it('splits the shares among the listed categories when a refund is left out', () => {
    const r = build({
      periods: [period('p3', 8)],
      averageIds: [],
      selectedId: 'p3',
      totals: [
        row('p3', 'expense', 'compras', 30000, 'credit_card'),
        row('p3', 'expense', 'mercado', 10000),
        row('p3', 'income', 'restaurante', 20000, 'credit_card'),
      ],
      upcomingExpense: 0,
      isOpen: false,
    });

    const shares = r.categories.map(({ share }) => share);
    expect(shares).toEqual([75, 25]);
  });

  const closedInput = { periods, selectedId: 'p3', totals, upcomingExpense: 0, isOpen: false };

  it('tells which periods of the history can be compared', () => {
    const dataThrough = spMidnight('2026-08-20');
    const r = build({
      ...closedInput,
      periods: [
        { ...period('p2', 7), comparable: false, dataThrough },
        { ...period('p3', 8), comparable: false, isOpen: true },
      ],
      isOpen: true,
    });

    expect(r.history).toMatchObject([
      { periodId: 'p2', comparable: false, dataThrough, isOpen: false },
      { periodId: 'p3', comparable: false, dataThrough: null, isOpen: true },
    ]);
    expect(r.period).toEqual({
      id: 'p3',
      label: 'p3',
      startDate: period('p3', 8).startDate,
      endDate: period('p3', 8).endDate,
      isOpen: true,
    });
  });

  it('shows a period left out of the average without counting it', () => {
    const r = build({ ...closedInput, averageIds: ['p2'] });

    expect(r.history.map(({ periodId }) => periodId)).toEqual(['p0', 'p1', 'p2', 'p3']);
    expect(r.spending).toMatchObject({ averageExpense: 140000, periodsCompared: 1 });
    expect(r.categories.find((c) => c.categoryId === 'mercado')).toMatchObject({
      averageAmount: 120000,
    });
  });

  it('lists what the average had and the period did not, even from outside the window', () => {
    const r = build({
      ...closedInput,
      periods: [period('p2', 7), period('p3', 8)],
      totals: [
        ...totals,
        row('p1', 'expense', 'viagem', 90000),
        // Estorno maior que as compras no escolhido: também não é gasto dele.
        row('p2', 'expense', 'roupa', 30000, 'credit_card'),
        row('p3', 'income', 'roupa', 5000, 'credit_card'),
        // Média zerada ou negativa: não mudou nada.
        row('p2', 'income', 'casa', 8000, 'credit_card'),
      ],
    });

    expect(r.zeroedCategories).toEqual([
      { categoryId: 'viagem', name: 'viagem', averageAmount: 45000 },
      { categoryId: 'lazer', name: 'lazer', averageAmount: 20000 },
      { categoryId: 'roupa', name: 'roupa', averageAmount: 15000 },
    ]);
  });

  it('has no zeroed category without an average', () => {
    expect(build({ ...closedInput, averageIds: [] }).zeroedCategories).toEqual([]);
  });

  it('averages a period that is outside the window', () => {
    const r = build({ ...closedInput, periods: [period('p3', 8)], averageIds: ['p1', 'p2'] });

    expect(r.history).toHaveLength(1);
    expect(r.spending).toMatchObject({ averageExpense: 120000, periodsCompared: 2 });
  });

  it('gives each period of the history its own categories, biggest first', () => {
    const r = build({
      ...closedInput,
      totals: [...totals, row('p3', 'income', 'viagem', 4000, 'credit_card')],
    });

    expect(
      r.history.map(({ categories }) => categories.map((c) => [c.categoryId, c.amount]))
    ).toEqual([
      [],
      [
        ['mercado', 80000],
        ['lazer', 20000],
      ],
      [
        ['mercado', 120000],
        ['lazer', 20000],
      ],
      [
        ['mercado', 150000],
        ['farmacia', 10000],
      ],
    ]);
    // As categorias menos o estorno líquido fecham com o gasto do período.
    expect(r.history.at(-1)!.expense).toBe(150000 + 10000 - 4000);
  });

  it('adds the unposted part to the amount and counts only posted expenses', () => {
    const r = build({
      ...closedInput,
      totals: [
        { ...row('p3', 'expense', 'mercado', 30000), count: 3 },
        { ...row('p3', 'expense', 'mercado', 20000, 'credit_card'), count: 2 },
        row('p3', 'income', 'mercado', 5000, 'credit_card'),
      ],
      unposted: [unpostedRow('p3', 'mercado', 7000), unpostedRow('p3', 'card-unposted', 9000)],
    });

    expect(r.history.at(-1)!.categories).toEqual([
      { categoryId: 'mercado', name: 'mercado', amount: 52000, unposted: 7000, count: 5 },
      {
        categoryId: 'card-unposted',
        name: 'card-unposted',
        amount: 9000,
        unposted: 9000,
        count: 0,
      },
    ]);
    expect(r.spending.expense).toBe(61000);
  });

  it('keeps the unposted part within the category amount', () => {
    const r = build({
      ...closedInput,
      totals: [
        row('p3', 'expense', 'mercado', 3000, 'credit_card'),
        row('p3', 'income', 'mercado', 8000, 'credit_card'),
      ],
      unposted: [unpostedRow('p3', 'mercado', 7000)],
    });

    expect(r.history.at(-1)!.categories).toEqual([
      { categoryId: 'mercado', name: 'mercado', amount: 2000, unposted: 2000, count: 1 },
    ]);
  });

  it('leaves a category refunded beyond its spending out of the period', () => {
    const r = build({
      ...closedInput,
      totals: [
        row('p3', 'expense', 'mercado', 30000, 'credit_card'),
        row('p3', 'expense', 'lazer', 5000, 'credit_card'),
        row('p3', 'income', 'lazer', 8000, 'credit_card'),
      ],
    });

    expect(r.history.at(-1)!.categories.map((c) => c.categoryId)).toEqual(['mercado']);
  });

  it('has no categories in a period with refunds only', () => {
    const r = build({
      ...closedInput,
      totals: [row('p3', 'income', 'mercado', 8000, 'credit_card')],
    });

    expect(r.history.at(-1)).toMatchObject({ expense: 0, categories: [] });
  });
});
