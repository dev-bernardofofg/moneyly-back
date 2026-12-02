import { AmountItem } from './amount.types';

export const sumAmounts = <T extends AmountItem>(items: T[]): number =>
  items.reduce((sum, item) => sum + Number(item.amount), 0);

// Centavos → texto em reais para mensagem e CSV ("1050" → "10,50").
export const formatCents = (cents: number | null | undefined): string => {
  let value = 0;
  if (cents != null) value = cents;
  return (value / 100).toFixed(2).replace('.', ',');
};
