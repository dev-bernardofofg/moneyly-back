import type { CategorizedFlowItem } from '../transaction.types';
import { flowTotals } from './flow-totals';

// Só gasto por categoria, com estorno de cartão abatendo; entrada comum não entra.
export const expenseByCategory = (
  items: CategorizedFlowItem[],
  cardIds: ReadonlySet<string>
): Record<string, number> => {
  const groups = new Map<string, CategorizedFlowItem[]>();
  for (const item of items) {
    const group = groups.get(item.category.id);
    if (group) group.push(item);
    else groups.set(item.category.id, [item]);
  }

  const byCategory: Record<string, number> = {};
  for (const [categoryId, group] of groups) {
    if (!group.some((item) => item.type === 'expense')) continue;
    byCategory[categoryId] = flowTotals(group, cardIds).expense;
  }
  return byCategory;
};
