import { sumAmounts } from '@core/helpers/amount';
import { resolveBillAmount } from '@modules/account/helpers/bill-amount';
import type {
  AccountCategoryTotal,
  CardDueTotal,
} from '@modules/transaction/repositories/ITransactionRepository';
import type {
  BillAmount,
  CardBillAmounts,
  CardBillCategory,
  CardBillProjection,
  InformedBill,
} from '../overview.types';
import { toMoney } from './free-balance';

export const toDueBills = (rows: CardDueTotal[]): BillAmount[] =>
  rows.map(({ accountId, due, total }) => ({ accountId, due, amount: total }));

const toCategories = (
  billed: AccountCategoryTotal[],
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
