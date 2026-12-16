import { sumAmounts } from '@core/helpers/amount';
import type { Account } from '@infra/db/schema.types';
import { resolveBillAmount } from '@modules/account/helpers/bill-amount';
import { closingDateOf, dueClosingIn } from '@modules/account/helpers/billing-date';
import type { PeriodDays } from '@modules/financial-period/financial-period.types';
import { getCurrentFinancialPeriod } from '@modules/financial-period/helpers/financial-period';
import { CARD_UNPOSTED_CATEGORY } from '../transaction.constants';
import type {
  CardBillAttribution,
  CardBillClosing,
  CardUnpostedRow,
  UnpostedFilters,
  UnpostedPeriod,
  UnpostedProjection,
} from '../transaction.types';

/**
 * Fatura de cada cartão que fecha em cada período, pela mesma regra das faturas do período. Dois
 * períodos guardados com o mesmo início casam com a mesma fatura: ela fica com o que a escrita
 * usaria pelos dias atuais, ou com o primeiro.
 */
export const billsClosingIn = (
  cards: Pick<Account, 'id' | 'closingDay' | 'dueDay'>[],
  periods: UnpostedPeriod[],
  days: PeriodDays
): CardBillClosing[] => {
  const bills = new Map<string, CardBillAttribution>();
  for (const card of cards) {
    for (const period of periods) {
      const due = dueClosingIn(card, period, days);
      if (!due) continue;
      const closing = closingDateOf(due, card.closingDay!, card.dueDay!);
      const writes = getCurrentFinancialPeriod(
        days.financialDayStart,
        days.financialDayEnd,
        closing
      );
      const isWritePeriod = period.endDate.getTime() === writes.endDate.getTime();
      const key = `${card.id}:${due.getTime()}`;
      const current = bills.get(key);
      if (current && (current.isWritePeriod || !isWritePeriod)) continue;
      bills.set(key, { bill: { periodId: period.id, accountId: card.id, due }, isWritePeriod });
    }
  }
  return [...bills.values()].map(({ bill }) => bill);
};

/** "Não detalhado" não é categoria gravada: a coluna é uuid e a busca pelas linhas quebraria. */
export const isUnpostedCategory = (category: string | undefined) =>
  category === CARD_UNPOSTED_CATEGORY.id;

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
