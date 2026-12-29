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

const expense = (title: string, categoryId: string) =>
  ({ title, categoryId, type: 'expense' }) as const;
const income = (title: string, categoryId: string) =>
  ({ title, categoryId, type: 'income' }) as const;

const CATEGORIES = [
  { id: 'outros', name: 'Outros' },
  { id: 'alimentacao', name: 'Alimentação' },
  { id: 'transporte', name: 'Transporte' },
  { id: 'compras', name: 'Compras' },
  { id: 'salario', name: 'Salário' },
  { id: 'contas', name: 'Contas' },
  { id: 'pessoal', name: 'Café da firma' },
  { id: 'recebido', name: 'Recebido' },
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
      [expense('COMPRA CARTAO 05/10 PADARIA SAO JOAO', 'pessoal')],
      CATEGORIES
    );

    expect(idOf(suggester, 'COMPRA CARTAO DEB 12/10 PADARIA SAO JOAO', 'expense')).toBe('pessoal');
  });

  it('ignores history entries saved as the fallback category', () => {
    const suggester = buildImportCategorySuggester(
      [expense('PADARIA SAO JOAO', 'outros')],
      CATEGORIES
    );

    expect(idOf(suggester, 'PADARIA SAO JOAO', 'expense')).toBe('alimentacao');
  });

  it('falls back to a similar description in history, then to Outros', () => {
    const suggester = buildImportCategorySuggester(
      [expense('Academia Corpo Livre', 'pessoal')],
      CATEGORIES
    );

    expect(idOf(suggester, 'PIX ENVIADO CORPO LIVRE FITNESS', 'expense')).toBe('pessoal');
    expect(idOf(suggester, 'PIX ENVIADO FULANO DE TAL', 'expense')).toBe('outros');
  });
});

describe('history of a category that is not listed', () => {
  const without = (id: string) => CATEGORIES.filter((category) => category.id !== id);

  it('falls through to the keyword rule', () => {
    const suggester = buildImportCategorySuggester(
      [expense('PADARIA SAO JOAO', 'pessoal')],
      without('pessoal')
    );

    expect(suggester.suggest('PADARIA SAO JOAO', 'expense')).toEqual({
      categoryId: 'alimentacao',
      source: 'rule',
    });
  });

  it('falls through to the fallback, for the same and for a similar description', () => {
    const suggester = buildImportCategorySuggester(
      [expense('Academia Corpo Livre', 'pessoal')],
      without('pessoal')
    );
    const fallback = { categoryId: 'outros', source: 'fallback' };

    expect(suggester.suggest('Academia Corpo Livre', 'expense')).toEqual(fallback);
    expect(suggester.suggest('PIX ENVIADO CORPO LIVRE FITNESS', 'expense')).toEqual(fallback);
  });

  it('suggests nothing when Outros is not listed either', () => {
    const suggester = buildImportCategorySuggester(
      [expense('PIX ENVIADO FULANO DE TAL', 'outros')],
      without('outros')
    );

    expect(suggester.suggest('PIX ENVIADO FULANO DE TAL', 'expense')).toEqual({
      categoryId: null,
      source: 'fallback',
    });
  });
});

describe('history of the other transaction type', () => {
  it('does not give a sent Pix the category of a received one', () => {
    const suggester = buildImportCategorySuggester(
      [income('Pix recebido: Cp :00000000-ANA LIMA PRADO', 'recebido')],
      CATEGORIES
    );

    expect(idOf(suggester, 'Pix enviado: Cp :00000000-ANA LIMA PRADO', 'expense')).toBe('outros');
    expect(idOf(suggester, 'Pix enviado: Cp :00000000-ANA ROCHA', 'expense')).toBe('outros');
  });

  it('gives a refund the category of the purchase', () => {
    const suggester = buildImportCategorySuggester(
      [expense('Compra no débito HOTELARIA', 'pessoal')],
      CATEGORIES
    );

    expect(idOf(suggester, 'Compra no débito HOTELARIA', 'income')).toBe('pessoal');
    expect(idOf(suggester, 'Estorno - Compra no débito HOTELARIA', 'income')).toBe('pessoal');
  });

  it('prefers what an income was before to what an expense was', () => {
    const suggester = buildImportCategorySuggester(
      [
        expense('Pix enviado: Cp :00000000-ANA LIMA PRADO', 'pessoal'),
        income('Pix recebido: Cp :00000000-ANA LIMA PRADO', 'recebido'),
      ],
      CATEGORIES
    );

    expect(idOf(suggester, 'Pix recebido: Cp :00000000-ANA LIMA PRADO', 'income')).toBe('recebido');
  });
});

describe('Pix statement descriptions', () => {
  it('does not match two people by the words of the statement', () => {
    const suggester = buildImportCategorySuggester(
      [expense('Transferência enviada pelo Pix ANA LIMA - NU PAGAMENTOS - IP (0260)', 'pessoal')],
      CATEGORIES
    );

    const title = 'Transferência enviada pelo Pix BRUNO ROCHA - NU PAGAMENTOS - IP (0260)';
    expect(idOf(suggester, title, 'expense')).toBe('outros');
  });

  it.each([
    'Transferência enviada pelo Pix ANA LIMA - MERCADO PAGO IP LTDA. (0323)',
    'Transferência enviada pelo Pix - ANA LIMA - •••.000.000-•• - MERCADO PAGO IP LTDA. (0323)',
  ])('does not read the bank of the receiver as a store: "%s"', (title) => {
    const suggester = buildImportCategorySuggester([], CATEGORIES);

    expect(idOf(suggester, title, 'expense')).toBe('outros');
  });

  it('recognizes the same receiver in another bank', () => {
    const suggester = buildImportCategorySuggester(
      [expense('Transferência enviada pelo Pix ANA LIMA - NU PAGAMENTOS - IP (0260)', 'pessoal')],
      CATEGORIES
    );

    const title = 'Transferência enviada pelo Pix ANA LIMA - BCO DO BRASIL S.A. (0001)';
    expect(suggester.suggest(title, 'expense')).toEqual({
      categoryId: 'pessoal',
      source: 'history',
    });
  });

  it.each([
    ['ANA SOUZA', 'CARLA SOUZA'],
    ['LUIZ HENRIQUE DOS SANTOS PRADO', 'FLAVIA SANTOS DA COSTA'],
    ['QUADRA PAY SERVICOS LTDA', 'CLINICA CENTRAL SERVICOS MEDICOS LTDA'],
  ])('does not match "%s" and "%s" by one shared word', (known, title) => {
    const suggester = buildImportCategorySuggester(
      [expense(`Pix enviado: Cp :00000000-${known}`, 'pessoal')],
      CATEGORIES
    );

    expect(suggester.suggest(`Pix enviado: Cp :00000000-${title}`, 'expense').source).not.toBe(
      'history'
    );
  });

  it('follows the most similar description, not the most recent one', () => {
    const suggester = buildImportCategorySuggester(
      [expense('ESTUDIO CORPO LIVRE CENTRO', 'contas'), expense('CORPO LIVRE FITNESS', 'pessoal')],
      CATEGORIES
    );

    expect(idOf(suggester, 'CORPO LIVRE FITNESS RECIFE', 'expense')).toBe('pessoal');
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
      [expense('BOX CHINA', 'alimentacao')],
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
