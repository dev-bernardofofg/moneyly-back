import {
  buildImportCategorySuggester,
  isBillPayment,
  isCarriedBalance,
  significantTokens,
} from '@modules/transaction/helpers/import-category-suggester';

const idOf = (
  suggester: ReturnType<typeof buildImportCategorySuggester>,
  title: string,
  type: 'income' | 'expense'
) => suggester.suggest(title, type).categoryId;

const CATEGORIES = [
  { id: 'outros', name: 'Outros' },
  { id: 'alimentacao', name: 'Alimentação' },
  { id: 'transporte', name: 'Transporte' },
  { id: 'compras', name: 'Compras' },
  { id: 'salario', name: 'Salário' },
  { id: 'contas', name: 'Contas' },
  { id: 'pessoal', name: 'Café da firma' },
];

describe('significantTokens', () => {
  it('drops bank noise, numbers and dates', () => {
    expect(significantTokens('COMPRA CARTAO DEB MC 12/10 PADARIA SÃO JOÃO')).toEqual([
      'padaria',
      'sao',
      'joao',
    ]);
  });
});

describe('buildImportCategorySuggester', () => {
  it('categorizes by keyword when there is no history', () => {
    const suggester = buildImportCategorySuggester([], CATEGORIES);

    expect(idOf(suggester, 'COMPRA CARTAO DEB MC 12/10 PADARIA SAO JOAO', 'expense')).toBe(
      'alimentacao'
    );
    expect(idOf(suggester, 'UBER *TRIP HELP.UBER.COM', 'expense')).toBe('transporte');
    expect(idOf(suggester, 'PIX RECEBIDO SALARIO EMPRESA X', 'income')).toBe('salario');
    expect(idOf(suggester, 'PAGAMENTO CONTA ENERGIA NEOENERGIA', 'expense')).toBe('contas');
  });

  it('prefers the more specific phrase over a single word', () => {
    const suggester = buildImportCategorySuggester([], CATEGORIES);

    expect(idOf(suggester, 'MERCADO LIVRE *PEDIDO 123', 'expense')).toBe('compras');
    expect(idOf(suggester, 'SUPERMERCADO BOM PRECO', 'expense')).toBe('alimentacao');
  });

  it('only applies rules of the same transaction type', () => {
    const suggester = buildImportCategorySuggester([], CATEGORIES);

    expect(idOf(suggester, 'ESTORNO SALARIO', 'expense')).toBe('outros');
  });

  it('reuses the category the user chose for the same description', () => {
    const suggester = buildImportCategorySuggester(
      [{ title: 'COMPRA CARTAO 05/10 PADARIA SAO JOAO', categoryId: 'pessoal' }],
      CATEGORIES
    );

    expect(idOf(suggester, 'COMPRA CARTAO DEB 12/10 PADARIA SAO JOAO', 'expense')).toBe('pessoal');
  });

  it('ignores history entries saved as the fallback category', () => {
    const suggester = buildImportCategorySuggester(
      [{ title: 'PADARIA SAO JOAO', categoryId: 'outros' }],
      CATEGORIES
    );

    expect(idOf(suggester, 'PADARIA SAO JOAO', 'expense')).toBe('alimentacao');
  });

  it('falls back to a shared word in history, then to Outros', () => {
    const suggester = buildImportCategorySuggester(
      [{ title: 'Academia Corpo Livre', categoryId: 'pessoal' }],
      CATEGORIES
    );

    expect(idOf(suggester, 'PIX ENVIADO CORPO LIVRE FITNESS', 'expense')).toBe('pessoal');
    expect(idOf(suggester, 'PIX ENVIADO FULANO DE TAL', 'expense')).toBe('outros');
  });
});

describe('credit card statement descriptions', () => {
  const suggester = buildImportCategorySuggester([], CATEGORIES);

  it.each([
    ['DL*UberRides', 'transporte'],
    ['Uber UBER *TRIP HELP.U', 'transporte'],
    ['VersadoCafes', 'alimentacao'],
    ['99Food *12345678 Fulano', 'alimentacao'],
    ['CRIS BURGUER', 'alimentacao'],
    ['ABREU E LIMA PIZZA', 'alimentacao'],
    ['KdinhomeMercado', 'alimentacao'],
    ['MLP *KaBuM-KaBuM (Parcela 03 de 04)', 'compras'],
    ['IOF INTERNACIONAL', 'contas'],
    ['JUROS PIX CREDITO', 'contas'],
  ])('categorizes "%s"', (title, expected) => {
    expect(idOf(suggester, title, 'expense')).toBe(expected);
  });
});

describe('suggestion source', () => {
  it('reports where the suggestion came from', () => {
    const suggester = buildImportCategorySuggester(
      [{ title: 'BOX CHINA', categoryId: 'alimentacao' }],
      CATEGORIES
    );

    expect(suggester.suggest('BOX CHINA', 'expense').source).toBe('history');
    expect(suggester.suggest('DL*UberRides', 'expense').source).toBe('rule');
    expect(suggester.suggest('LOJA DESCONHECIDA XYZ', 'expense')).toEqual({
      categoryId: 'outros',
      source: 'fallback',
    });
  });
});

describe('isBillPayment', () => {
  it('flags the previous bill payment credited on a card statement', () => {
    expect(isBillPayment('PAGAMENTO ON LINE', 'income', 'credit_card')).toBe(true);
    expect(isBillPayment('PAGTO FATURA CARTAO', 'income', 'credit_card')).toBe(true);
  });

  it('flags the bill payment debited on a checking statement', () => {
    expect(isBillPayment('PAGAMENTO FATURA CARTAO INTER', 'expense', 'checking')).toBe(true);
    expect(isBillPayment('PAG FATURA', 'expense', 'checking')).toBe(true);
    expect(isBillPayment('FATURA CARTAO DE CREDITO', 'expense', 'checking')).toBe(true);
  });

  it('does not flag regular income or expenses', () => {
    expect(isBillPayment('PIX RECEBIDO FULANO', 'income', 'checking')).toBe(false);
    expect(isBillPayment('PAGAMENTO ON LINE', 'expense', 'checking')).toBe(false);
    expect(isBillPayment('PAGAMENTO BOLETO CONDOMINIO', 'expense', 'checking')).toBe(false);
  });

  it('never takes an income on checking for a bill payment', () => {
    expect(isBillPayment('PAGAMENTO RECEBIDO', 'income', 'checking')).toBe(false);
    expect(isBillPayment('PAGAMENTO ON LINE', 'income', 'checking')).toBe(false);
  });

  it('never takes an expense on a card for a bill payment', () => {
    expect(isBillPayment('PAGAMENTO FATURA CARTAO', 'expense', 'credit_card')).toBe(false);
  });
});

describe('isCarriedBalance', () => {
  it('flags the previous bill balance debited on a card statement', () => {
    const title = 'Valor pendente do mês anterior (rotativo)';

    expect(isCarriedBalance(title, 'expense', 'credit_card')).toBe(true);
    expect(isCarriedBalance('Saldo restante da fatura anterior', 'expense', 'credit_card')).toBe(
      true
    );
  });

  it('does not flag purchases, credits or lines of a checking statement', () => {
    const title = 'Valor pendente do mês anterior (rotativo)';

    expect(isCarriedBalance('Mercado Anterior Ltda', 'expense', 'credit_card')).toBe(false);
    expect(isCarriedBalance('Valor pendente de entrega', 'expense', 'credit_card')).toBe(false);
    expect(isCarriedBalance(title, 'income', 'credit_card')).toBe(false);
    expect(isCarriedBalance(title, 'expense', 'checking')).toBe(false);
  });

  it('does not flag a store whose name only contains the words', () => {
    const store = 'Loja Saldo Restante Anterior';

    expect(isCarriedBalance(store, 'expense', 'credit_card')).toBe(false);
  });
});
