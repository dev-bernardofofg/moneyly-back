import type { IFlowRow } from '@modules/transaction';

// Entrada em cartão é estorno: abate o gasto, não é dinheiro que entrou (igual ao flowTotals).
export const isCardRefund = ({ type, accountType }: Pick<IFlowRow, 'type' | 'accountType'>) =>
  type === 'income' && accountType === 'credit_card';
