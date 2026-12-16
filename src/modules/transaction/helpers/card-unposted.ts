import { sumAmounts } from '@core/helpers/amount';
import type { Account } from '@infra/db/schema.types';
import { resolveBillAmount } from '@modules/account/helpers/bill-amount';
import { dueClosingIn } from '@modules/account/helpers/billing-date';
import type { PeriodDays } from '@modules/financial-period/financial-period.types';
import { CARD_UNPOSTED_CATEGORY } from '../transaction.constants';
import type {
  CardBillClosing,
  CardUnpostedRow,
  UnpostedFilters,
  UnpostedPeriod,
  UnpostedProjection,
} from '../transaction.types';

/** Fatura de cada cartão que fecha em cada período, pela mesma regra das faturas do período. */
export const billsClosingIn = (
  cards: Pick<Account, 'id' | 'closingDay' | 'dueDay'>[],
  periods: UnpostedPeriod[],
  days: PeriodDays
): CardBillClosing[] =>
  periods.flatMap((period) =>
    cards.flatMap((card) => {
      const due = dueClosingIn(card, period, days);
      if (!due) return [];
      return [{ periodId: period.id, accountId: card.id, due }];
    })
  );

/**
 * Total da fatura (o mesmo das faturas abertas) menos o lançado. Parcela prevista fica na
 * categoria dela; o que o informado passa do conhecido vira "Não detalhado".
 */
export const unpostedRowsOf = (
  accountId: string,
  posted: number,
  projected: UnpostedProjection[],
  informed: number | null
): CardUnpostedRow[] => {
  const projectedTotal = sumAmounts(projected);
  const { amount: total } = resolveBillAmount(posted + projectedTotal, informed);
  const excess = total - posted - projectedTotal;

  const byCategory = new Map<string, CardUnpostedRow>();
  for (const { categoryId, categoryName, amount } of projected) {
    let row = byCategory.get(categoryId);
    if (!row) {
      row = {
        accountId,
        type: 'expense',
        amount: 0,
        category: { id: categoryId, name: categoryName },
      };
      byCategory.set(categoryId, row);
    }
    row.amount += amount;
  }
  const rows = [...byCategory.values()];
  if (excess > 0) {
    rows.push({
      accountId,
      type: 'expense',
      amount: excess,
      category: { ...CARD_UNPOSTED_CATEGORY },
    });
  }
  return rows;
};

export const filterUnposted = (rows: CardUnpostedRow[], { accountId, category }: UnpostedFilters) =>
  rows.filter(
    (row) =>
      (!accountId || row.accountId === accountId) && (!category || row.category.id === category)
  );
