import { sumAmounts } from '@core/helpers/amount';
import type { Account } from '@infra/db/schema.types';
import { resolveBillAmount } from '@modules/account/helpers/bill-amount';
import { dueDateInPeriod } from '@modules/account/helpers/billing-date';
import type {
  AccountCategoryTotal,
  CardPeriodTotal,
} from '@modules/transaction/repositories/ITransactionRepository';
import type { ProjectedInstallment } from '@modules/transaction/transaction.types';
import type {
  BillAmount,
  CardBillAmounts,
  CardBillCategory,
  InformedBill,
} from '../overview.types';
import { toMoney } from './free-balance';

/** Somas por período viram faturas por vencimento. */
export const toPeriodBills = (
  rows: CardPeriodTotal[],
  cards: Pick<Account, 'id' | 'dueDay'>[]
): BillAmount[] => {
  const dueDays = new Map(cards.map(({ id, dueDay }) => [id, dueDay]));
  return rows.flatMap(({ accountId, startDate, endDate, total }) => {
    const due = dueDateInPeriod(dueDays.get(accountId)!, startDate, endDate);
    return due ? [{ accountId, due, amount: total }] : [];
  });
};

const toCategories = (
  billed: AccountCategoryTotal[],
  projected: ProjectedInstallment[]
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
  projected: ProjectedInstallment[],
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
