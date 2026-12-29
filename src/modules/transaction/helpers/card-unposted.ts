import { sumAmounts } from '@core/helpers/amount';
import type { Account } from '@infra/db/schema.types';
import { closingDateOf, duesClosingIn, resolveBillAmount } from '@modules/account';
import { pickContaining } from '@modules/financial-period/helpers/timeline';
import { CARD_UNPOSTED_CATEGORY } from '../transaction.constants';
import type {
  CardBillClosing,
  CardUnpostedRow,
  UnpostedFilters,
  UnpostedInformed,
  UnpostedPeriod,
  UnpostedProjection,
} from '../transaction.types';

/**
 * Faturas de cada cartão que fecham em cada período: zero, uma ou várias. Períodos gravados que se
 * sobrepõem (antes da migração) casam com a mesma fatura: ela conta no que a escrita usaria para o
 * fechamento dela, onde estão as compras lançadas.
 */
export const billsClosingIn = (
  cards: Pick<Account, 'id' | 'closingDay' | 'dueDay'>[],
  periods: UnpostedPeriod[]
): CardBillClosing[] => {
  const bills = new Map<string, CardBillClosing>();
  for (const card of cards) {
    for (const period of periods) {
      for (const due of duesClosingIn(card, period)) {
        const key = `${card.id}:${due.getTime()}`;
        if (bills.has(key)) continue;
        const owner = pickContaining(periods, closingDateOf(due, card.closingDay!, card.dueDay!))!;
        bills.set(key, { periodId: owner.id, accountId: card.id, due });
      }
    }
  }
  return [...bills.values()];
};

/** "Não detalhado" não é categoria gravada: a coluna é uuid e a busca pelas linhas quebraria. */
export const isUnpostedCategory = (category: string | undefined) =>
  category === CARD_UNPOSTED_CATEGORY.id;

/**
 * Total da fatura (o mesmo das faturas abertas) menos o lançado. Parcela prevista fica na
 * categoria dela; o que o informado passa do conhecido vira "Não detalhado", menos o saldo que
 * veio da fatura anterior: ele já foi gasto lá.
 */
export const unpostedRowsOf = (
  accountId: string,
  posted: number,
  projected: UnpostedProjection[],
  informed: UnpostedInformed | null
): CardUnpostedRow[] => {
  const projectedTotal = sumAmounts(projected);
  let excess = 0;
  if (informed) {
    const { amount: total } = resolveBillAmount(posted + projectedTotal, informed.amount);
    excess = total - posted - projectedTotal - informed.carriedAmount;
  }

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
