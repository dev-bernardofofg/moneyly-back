import { buildTransactionsCsv } from '../../../../src/modules/transaction/helpers/transaction-csv';
import type {
  CardUnpostedRow,
  TransactionWithCategory,
} from '../../../../src/modules/transaction/transaction.types';

const posted = {
  id: 'tx-1',
  type: 'income',
  title: '=SUM(A1)',
  amount: 150000,
  description: null,
  date: new Date('2026-12-05T03:00:00.000Z'),
  category: { id: 'c1', name: 'Salário' },
} as unknown as TransactionWithCategory;

const unposted = {
  accountId: 'a1',
  type: 'expense',
  amount: 2500,
  category: { id: 'c2', name: 'Mercado' },
} as unknown as CardUnpostedRow;

describe('buildTransactionsCsv', () => {
  it('writes the header, a posted row and an unposted card row', () => {
    const lines = buildTransactionsCsv([posted], [unposted]).split('\r\n');

    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('"ID";"Tipo";"Título";"Valor";"Categoria";"Descrição";"Data"');
    expect(lines[1]).toContain('"tx-1";"Receita";"\'=SUM(A1)"');
    expect(lines[1]).toContain('"Salário";"";"05/12/2026"');
    expect(lines[2]).toMatch(/^"";"Despesa";".+";"25,00";"Mercado";"";""$/);
  });

  it('writes only the header when there is nothing to export', () => {
    expect(buildTransactionsCsv([], [])).toBe(
      '"ID";"Tipo";"Título";"Valor";"Categoria";"Descrição";"Data"'
    );
  });
});
