import { sumAmounts } from '@core/helpers/amount';
import { resolveBillAmount } from '@modules/account';
import type { AccountCategoryTotal, CardDueTotal } from '@modules/transaction';
import type { BillAmount, InformedBill } from '@modules/account';
import type { CardBillAmounts, CardBillCategory, CardBillProjection } from '../overview.types';
import { toMoney } from './free-balance';

export const toDueBills = (rows: CardDueTotal[]): BillAmount[] =>
  rows.map(({ accountId, due, total }) => ({ accountId, due, amount: total }));

// Fatura com saldo credor (estorno maior que as compras) não devolve dinheiro: o banco abate o
// crédito da fatura seguinte do mesmo cartão. Sem fatura seguinte, o crédito se perde.
export const carryCreditToNextBill = (bills: BillAmount[]): BillAmount[] => {
  const merged = new Map<string, BillAmount>();
  for (const { accountId, due, amount } of bills) {
    const key = `${accountId}:${due.getTime()}`;
    const known = merged.get(key);
    if (known) known.amount += amount;
    else merged.set(key, { accountId, due, amount });
  }

  const ordered = [...merged.values()].sort(
    (a, b) => a.accountId.localeCompare(b.accountId) || a.due.getTime() - b.due.getTime()
  );
  let carry = 0;
  let carryCard = '';
  return ordered.map(({ accountId, due, amount }) => {
    if (accountId !== carryCard) carry = 0;
    carryCard = accountId;
    const net = amount + carry;
    carry = Math.min(net, 0);
    return { accountId, due, amount: Math.max(net, 0) };
  });
};

export const toCategories = (
  billed: Pick<AccountCategoryTotal, 'categoryId' | 'categoryName' | 'total'>[],
  projected: CardBillProjection[]
): CardBillCategory[] => {
  const rows = [
    ...billed.map(({ categoryId, categoryName, total }) => ({
      categoryId,
      categoryName,
      amount: total,
    })),
    ...projected,
  ];
  const categories = new Map<string, CardBillCategory>();
  for (const { categoryId, categoryName, amount } of rows) {
    let category = categories.get(categoryId);
    if (!category) {
      category = { categoryId, name: categoryName, amount: 0 };
      categories.set(categoryId, category);
    }
    category.amount += toMoney(amount);
  }
  return [...categories.values()].sort((a, b) => b.amount - a.amount);
};

/** Fatura de um cartão e vencimento: compras e parcelas previstas, ou o informado se for maior. */
export const toCardBillAmounts = (
  billed: AccountCategoryTotal[],
  projected: CardBillProjection[],
  informed?: InformedBill
): CardBillAmounts => {
  const categories = toCategories(billed, projected);
  const amounts: CardBillAmounts = {
    total: sumAmounts(categories),
    projected: sumAmounts(projected),
    informed: null,
    categories,
  };
  if (!informed) return amounts;
  amounts.total = resolveBillAmount(amounts.total, informed.amount).amount;
  amounts.informed = { amount: informed.amount, informedAt: informed.informedAt.toISOString() };
  return amounts;
};
