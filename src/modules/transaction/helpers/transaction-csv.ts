import { formatCents } from '@core/helpers/amount';
import { buildCsv, neutralizeFormula } from '@core/helpers/csv';
import { formatBrazilianDate } from '@core/helpers/dates';
import { CARD_UNPOSTED_TITLE } from '../transaction.constants';
import type { CardUnpostedRow, TransactionWithCategory } from '../transaction.types';

export const buildTransactionsCsv = (
  transactions: TransactionWithCategory[],
  unposted: CardUnpostedRow[]
): string => {
  const headers = ['ID', 'Tipo', 'Título', 'Valor', 'Categoria', 'Descrição', 'Data'];
  const rows = transactions.map((tx) => [
    tx.id,
    tx.type === 'income' ? 'Receita' : 'Despesa',
    neutralizeFormula(tx.title),
    formatCents(tx.amount),
    neutralizeFormula(tx.category.name),
    tx.description === null ? '' : neutralizeFormula(tx.description),
    formatBrazilianDate(tx.date),
  ]);
  for (const row of unposted) {
    rows.push([
      '',
      'Despesa',
      CARD_UNPOSTED_TITLE,
      formatCents(row.amount),
      neutralizeFormula(row.category.name),
      '',
      '',
    ]);
  }
  return buildCsv([headers, ...rows]);
};
