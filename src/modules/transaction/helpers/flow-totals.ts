import type { FlowItem, FlowTotals } from '../transaction.types';

// Entrada em cartão de crédito é estorno: abate o gasto, não é dinheiro que entrou.
const isCardRefund = (item: FlowItem, cardIds: ReadonlySet<string>): boolean =>
  item.type === 'income' && cardIds.has(item.accountId);

export const flowTotals = (items: FlowItem[], cardIds: ReadonlySet<string>): FlowTotals => {
  let income = 0;
  let expense = 0;
  for (const item of items) {
    const amount = Number(item.amount);
    if (item.type === 'expense') expense += amount;
    else if (isCardRefund(item, cardIds)) expense -= amount;
    else income += amount;
  }
  // Estorno maior que o gasto do recorte: a sobra conta como entrada, a saída não fica negativa.
  if (expense < 0) return { income: income - expense, expense: 0 };
  return { income, expense };
};
