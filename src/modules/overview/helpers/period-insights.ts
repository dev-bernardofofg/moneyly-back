import type { PeriodCategoryTotal } from '@modules/transaction/repositories/ITransactionRepository';
import type { CardUnpostedRow } from '@modules/transaction/transaction.types';
import type {
  BuildPeriodInsightsInput,
  CategoryPeriodAccumulator,
  InsightPeriod,
  PeriodFlow,
} from '../overview.types';
import { deltaOf, signalOf } from './comparative-insights';

/** Parte sem lançamento das faturas como mais uma soma por período e categoria do cartão. */
export const toUnpostedTotals = (
  periods: InsightPeriod[],
  unposted: Map<string, CardUnpostedRow[]>
): PeriodCategoryTotal[] =>
  periods.flatMap(({ id }) =>
    (unposted.get(id) || []).map(({ amount, category }) => ({
      periodId: id,
      type: 'expense' as const,
      accountType: 'credit_card' as const,
      categoryId: category.id,
      categoryName: category.name,
      total: amount,
    }))
  );

/**
 * Tudo por período financeiro (periodId), não por data: compra no cartão conta no período em que
 * a fatura fecha. A média usa só os períodos anteriores com movimento, para o começo do histórico
 * (sem lançamentos) não puxar a média para baixo.
 */
export function buildPeriodInsights({
  periods,
  selectedId,
  totals,
  upcomingExpense,
  isOpen,
}: BuildPeriodInsightsInput) {
  const flows = new Map<string, PeriodFlow>();
  for (const row of totals) {
    let entry = flows.get(row.periodId);
    if (!entry) entry = { income: 0, expense: 0 };
    // Entrada em cartão é estorno: abate o gasto, não é dinheiro que entrou (igual ao flowTotals).
    if (row.type === 'income' && row.accountType === 'credit_card') entry.expense -= row.total;
    else entry[row.type] += row.total;
    flows.set(row.periodId, entry);
  }
  const flowOf = (id: string): PeriodFlow => {
    const flow = flows.get(id);
    if (!flow) return { income: 0, expense: 0 };
    // Estorno maior que o gasto: a sobra conta como entrada, a saída não fica negativa.
    if (flow.expense < 0) return { income: flow.income - flow.expense, expense: 0 };
    return flow;
  };

  const selected = periods.find((period) => period.id === selectedId)!;
  const own = flowOf(selectedId);
  const upcoming = isOpen ? upcomingExpense : 0;
  const projectedExpense = own.expense + upcoming;

  const previous = periods.filter((period) => {
    const flow = flowOf(period.id);
    return period.id !== selectedId && flow.income + flow.expense > 0;
  });
  const previousIds = new Set(previous.map((period) => period.id));
  const averageOf = (total: number) =>
    previous.length ? Math.round(total / previous.length) : null;

  const averageExpense = averageOf(
    previous.reduce((total, period) => total + flowOf(period.id).expense, 0)
  );
  const deltaPct = averageExpense ? deltaOf(projectedExpense, averageExpense) : null;

  const byCategory = new Map<string, CategoryPeriodAccumulator>();
  for (const row of totals) {
    const isRefund = row.type === 'income' && row.accountType === 'credit_card';
    if (row.type !== 'expense' && !isRefund) continue;
    let amount = row.total;
    if (isRefund) amount = -row.total;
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

  return {
    period: { ...selected, isOpen },
    spending: {
      income: own.income,
      expense: own.expense,
      upcomingExpense: upcoming,
      projectedExpense,
      averageExpense,
      deltaPct,
      signal: signalOf(deltaPct),
      periodsCompared: previous.length,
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
        projectedExpense: isSelected ? projectedExpense : flow.expense,
        isSelected,
      };
    }),
    categories,
  };
}
