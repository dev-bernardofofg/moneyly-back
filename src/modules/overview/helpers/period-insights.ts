import type { CardUnpostedRow, IFlowRow, PeriodCategoryTotal } from '@modules/transaction';
import type {
  BuildPeriodInsightsInput,
  CategoryPeriodAccumulator,
  IHistoryCategory,
  PeriodFlow,
} from '../overview.types';
import { isCardRefund } from './card-refund';
import { deltaOf, signalOf } from './comparative-insights';

/** Parte sem lançamento das faturas como mais uma soma por período e categoria do cartão. */
export const toUnpostedTotals = (
  periodIds: string[],
  unposted: Map<string, CardUnpostedRow[]>
): PeriodCategoryTotal[] =>
  periodIds.flatMap((id) =>
    (unposted.get(id) || []).map(({ amount, category }) => ({
      periodId: id,
      type: 'expense' as const,
      accountType: 'credit_card' as const,
      categoryId: category.id,
      categoryName: category.name,
      total: amount,
      count: 0,
    }))
  );

export const toFlow = (rows: IFlowRow[]): PeriodFlow => {
  const flow = { income: 0, expense: 0 };
  for (const row of rows) {
    if (isCardRefund(row)) flow.expense -= row.total;
    else flow[row.type] += row.total;
  }
  // Estorno maior que o gasto: a sobra conta como entrada, a saída não fica negativa.
  if (flow.expense < 0) return { income: flow.income - flow.expense, expense: 0 };
  return flow;
};

// Quanto a linha pesa no gasto da categoria; null quando não é gasto.
const spendingOf = (row: PeriodCategoryTotal): number | null => {
  if (row.type === 'expense') return row.total;
  if (isCardRefund(row)) return -row.total;
  return null;
};

const groupByPeriod = (rows: PeriodCategoryTotal[]) => {
  const byPeriod = new Map<string, PeriodCategoryTotal[]>();
  for (const row of rows) {
    let group = byPeriod.get(row.periodId);
    if (!group) group = [];
    group.push(row);
    byPeriod.set(row.periodId, group);
  }
  return byPeriod;
};

// Categoria com estorno maior que o gasto fica de fora: a coluna não tem altura negativa.
const historyCategoriesOf = (
  posted: PeriodCategoryTotal[],
  unposted: PeriodCategoryTotal[]
): IHistoryCategory[] => {
  const byCategory = new Map<string, IHistoryCategory>();
  const entryOf = ({ categoryId, categoryName }: PeriodCategoryTotal) => {
    let entry = byCategory.get(categoryId);
    if (!entry) entry = { categoryId, name: categoryName, amount: 0, unposted: 0, count: 0 };
    byCategory.set(categoryId, entry);
    return entry;
  };
  for (const row of posted) {
    const amount = spendingOf(row);
    if (amount === null) continue;
    const entry = entryOf(row);
    entry.amount += amount;
    if (row.type === 'expense') entry.count += row.count;
  }
  for (const row of unposted) {
    const entry = entryOf(row);
    entry.amount += row.total;
    entry.unposted += row.total;
  }
  return [...byCategory.values()]
    .filter((entry) => entry.amount > 0)
    .map((entry) => ({ ...entry, unposted: Math.min(entry.unposted, entry.amount) }))
    .sort((a, b) => b.amount - a.amount);
};

/**
 * Tudo por período financeiro (periodId), não por data: compra no cartão conta no período em que
 * a fatura fecha. A média usa só os períodos de `averageIds`.
 */
export function buildPeriodInsights({
  periods,
  averageIds,
  selectedId,
  totals,
  unposted,
  upcoming,
  isOpen,
}: BuildPeriodInsightsInput) {
  const allRows = [...totals, ...unposted];
  const rowsByPeriod = groupByPeriod(allRows);
  const postedByPeriod = groupByPeriod(totals);
  const unpostedByPeriod = groupByPeriod(unposted);
  const flowOf = (id: string): PeriodFlow => toFlow(rowsByPeriod.get(id) || []);

  const selected = periods.find((period) => period.id === selectedId)!;
  const own = flowOf(selectedId);
  const upcomingOf = (id: string): number => upcoming.get(id) || 0;
  const upcomingExpense = upcomingOf(selectedId);
  const projectedExpense = own.expense + upcomingExpense;

  const previousIds = new Set(averageIds);
  const averageOf = (total: number) =>
    averageIds.length ? Math.round(total / averageIds.length) : null;

  const averageExpense = averageOf(averageIds.reduce((total, id) => total + flowOf(id).expense, 0));
  const deltaPct = averageExpense ? deltaOf(projectedExpense, averageExpense) : null;

  const byCategory = new Map<string, CategoryPeriodAccumulator>();
  for (const row of allRows) {
    const amount = spendingOf(row);
    if (amount === null) continue;
    const isSelected = row.periodId === selectedId;
    if (!isSelected && !previousIds.has(row.periodId)) continue;
    let entry = byCategory.get(row.categoryId);
    if (!entry) entry = { name: row.categoryName, amount: 0, previousTotal: 0 };
    if (isSelected) entry.amount += amount;
    else entry.previousTotal += amount;
    byCategory.set(row.categoryId, entry);
  }

  const spentCategories = [...byCategory.entries()].filter(([, entry]) => entry.amount > 0);
  // Estorno líquido de uma categoria sai da lista: a base é a soma do que aparece, para fechar 100%.
  const categoriesTotal = spentCategories.reduce((total, [, entry]) => total + entry.amount, 0);
  const categories = spentCategories
    .map(([categoryId, entry]) => {
      const averageAmount = averageOf(entry.previousTotal);
      const categoryDelta = averageAmount ? deltaOf(entry.amount, averageAmount) : null;
      return {
        categoryId,
        name: entry.name,
        amount: entry.amount,
        share: Number(((entry.amount / categoriesTotal) * 100).toFixed(1)),
        averageAmount,
        deltaPct: categoryDelta,
        signal: signalOf(categoryDelta),
      };
    })
    .sort((a, b) => b.amount - a.amount);

  // Tinha gasto na média e não tem no escolhido: a janela do histórico pode nem mostrar.
  const zeroedCategories = [...byCategory.entries()]
    .filter(([, entry]) => entry.amount <= 0)
    .flatMap(([categoryId, { name, previousTotal }]) => {
      const averageAmount = averageOf(previousTotal);
      if (!averageAmount || averageAmount < 0) return [];
      return [{ categoryId, name, averageAmount }];
    })
    .sort((a, b) => b.averageAmount - a.averageAmount);

  return {
    period: {
      id: selected.id,
      startDate: selected.startDate,
      endDate: selected.endDate,
      label: selected.label,
      isOpen,
    },
    spending: {
      income: own.income,
      expense: own.expense,
      upcomingExpense,
      projectedExpense,
      averageExpense,
      deltaPct,
      signal: signalOf(deltaPct),
      periodsCompared: averageIds.length,
    },
    history: periods.map((period) => {
      const flow = flowOf(period.id);
      const isSelected = period.id === selectedId;
      return {
        periodId: period.id,
        label: period.label,
        startDate: period.startDate,
        endDate: period.endDate,
        income: flow.income,
        expense: flow.expense,
        projectedExpense: flow.expense + upcomingOf(period.id),
        isSelected,
        comparable: period.comparable,
        dataThrough: period.dataThrough,
        isOpen: period.isOpen,
        categories: historyCategoriesOf(
          postedByPeriod.get(period.id) || [],
          unpostedByPeriod.get(period.id) || []
        ),
      };
    }),
    categories,
    zeroedCategories,
  };
}
