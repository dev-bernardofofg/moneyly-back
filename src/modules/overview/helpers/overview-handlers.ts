import { formatBrazilianDate } from '@core/helpers/dates';
import { flowTotals } from '@modules/transaction/helpers/flow-totals';
import type { TransactionWithCategory } from '@modules/transaction/repositories/transaction.repository';
import type { CategorizedFlowItem } from '@modules/transaction/transaction.types';
import type {
  CategoryChartItem,
  ChartCategory,
  PeriodChartData,
  RecentTransactionItem,
} from '../overview.types';

export const calculateStats = (
  transactions: CategorizedFlowItem[],
  cardIds: ReadonlySet<string>
) => {
  const { income: totalIncome, expense: totalExpense } = flowTotals(transactions, cardIds);

  const balance = totalIncome - totalExpense;
  const percentUsed =
    totalIncome > 0 ? Number(((totalExpense / totalIncome) * 100).toFixed(2)) : null;

  return {
    totalIncome,
    totalExpense,
    balance,
    percentUsed,
    remainingBudget: Math.max(0, totalIncome - totalExpense),
  };
};

export const getRecentTransactions = (
  transactions: TransactionWithCategory[]
): RecentTransactionItem[] => {
  return transactions
    .slice()
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 10)
    .map((tx) => ({
      id: tx.id,
      type: tx.type,
      amount: Number(tx.amount),
      date: formatBrazilianDate(tx.date),
      category: tx.category.name,
      description: tx.description || '',
    }));
};

export const calculatePeriodChartData = (
  transactions: CategorizedFlowItem[],
  cardIds: ReadonlySet<string>
): PeriodChartData => {
  const byCategory = new Map<string, CategorizedFlowItem[]>();
  transactions.forEach((tx) => {
    const rows = byCategory.get(tx.category.id);
    if (rows) rows.push(tx);
    else byCategory.set(tx.category.id, [tx]);
  });

  const categoryMap: Record<string, CategoryChartItem> = {};
  for (const [id, rows] of byCategory) {
    const { income, expense } = flowTotals(rows, cardIds);
    categoryMap[id] = { name: rows[0]!.category.name, income, expense };
  }

  const data: CategoryChartItem[] = Object.values(categoryMap).map((vals) => ({
    name: vals.name,
    income: Math.round(vals.income),
    expense: Math.round(vals.expense),
  }));

  const categories: ChartCategory[] = Object.entries(categoryMap).map(([id, vals]) => ({
    id,
    name: vals.name,
  }));

  return { data, categories };
};
