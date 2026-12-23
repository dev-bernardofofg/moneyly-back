import { spMidnight } from '@core/helpers/dates';
import { parseNubankBill } from '@modules/transaction/helpers/nubank-bill-parser';
import { isBillPayment } from '@modules/transaction/helpers/import-category-suggester';
import { isPdfExternalId } from '@modules/transaction/helpers/statement-source';

const ADJUSTMENT_TITLE = 'Encargos e saldos da fatura Nubank';

// Forma do texto extraído da fatura do Nubank, com dados inventados.
const build = (total: string | null) =>
  [
    'Fulano de Tal',
    'Nu Pagamentos S.A. - Nubank',
    'Data de vencimento: 7 NOV 2026',
    'RESUMO DA FATURA ATUAL',
    'Pagamento recebido −R$ 100,00',
    ...(total ? [`Total a pagar R$ ${total}`] : []),
    '03 OUT Compra no resumo que não pode entrar R$ 1,00',
    'TRANSAÇÕES DE 8 SET A 7 OUT',
    '28 DEZ •••• 1234 Loja Antiga - Parcela 2/3 R$ 300,00',
    '30 SET •••• 1234 Padaria Central R$ 8,50',
    '30 SET •••• 1234 Padaria Central R$ 8,50',
    '05 OUT •••• 5678 Estorno Loja −R$ 20,00',
    '02 JUN Pagamento da Fatura - Parcela 3/6',
    'Total a pagar: R$ 50,00. Parcelado em 6 vezes de R$ 9,00.',
    '9,00. Valor do IOF: R$ 1,00.',
    '-- 2 de 4 --',
    'FATURA 7 NOV 2026 EMISSÃO E ENVIO 7 OUT 2026',
    'TRANSAÇÕES DE 8 SET A 7 OUT',
    'R$ 70,00',
    '06 OUT Pagamento em 06 OUT −R$ 100,00',
    '06 OUT Saldo em atraso',
    '• Saldo em atraso de R$ 40,00. Valor do IOF R$ 1,00.',
    'R$ 40,00',
    '06 OUT Juros de atraso R$ 3,00',
    '06 OUT Encerramento de dívida −R$ 15,00',
  ].join('\n');

// compras: 300,00 + 8,50 + 8,50 − 20,00 + 70,00 = 367,00
describe('parseNubankBill', () => {
  const bill = parseNubankBill(build('400,00'))!;

  it('reads due date, total and account key', () => {
    expect(bill.dueDate).toEqual(spMidnight('2026-11-07'));
    expect(bill.total).toBe(40000);
    expect(bill.accountKey).toBe('nubank:fatura');
  });

  it('keeps purchases and the payment, and ignores debt rows and notes with R$', () => {
    expect(bill.transactions.map((t) => [t.title, t.type, t.amount])).toEqual([
      ['Loja Antiga - Parcela 2/3', 'expense', 30000],
      ['Padaria Central', 'expense', 850],
      ['Padaria Central', 'expense', 850],
      ['Estorno Loja', 'income', 2000],
      ['Pagamento da Fatura - Parcela 3/6', 'expense', 7000],
      ['Pagamento em 06 OUT', 'income', 10000],
      [ADJUSTMENT_TITLE, 'expense', 3300],
    ]);
  });

  it('infers the year from the due date and uses the latest entry date as through', () => {
    expect(bill.transactions[0]!.date).toEqual(spMidnight('2025-12-28'));
    expect(bill.transactions[1]!.date).toEqual(spMidnight('2026-09-30'));
    expect(bill.through).toEqual(spMidnight('2026-10-06'));
    expect(bill.transactions.at(-1)!.date).toEqual(bill.through);
  });

  it('adds a negative adjustment as income', () => {
    const adjusted = parseNubankBill(build('300,00'))!.transactions.at(-1)!;
    expect(adjusted).toMatchObject({ type: 'income', amount: 6700, title: ADJUSTMENT_TITLE });
  });

  it('adds no adjustment when the total matches or is missing', () => {
    const titles = (total: string | null) =>
      parseNubankBill(build(total))!.transactions.map((t) => t.title);
    expect(titles('367,00')).not.toContain(ADJUSTMENT_TITLE);
    expect(titles(null)).not.toContain(ADJUSTMENT_TITLE);
    expect(parseNubankBill(build(null))!.total).toBeNull();
  });

  it('gives stable, distinct ids across re-parses', () => {
    const again = parseNubankBill(build('400,00'))!;
    const ids = bill.transactions.map((t) => t.externalId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(again.transactions.map((t) => t.externalId)).toEqual(ids);
    expect(ids.at(-1)).toBe('nubank:fatura:2026-11-07:ajuste');
  });

  it('accepts an ASCII hyphen as the credit sign', () => {
    const text =
      'Nubank\nData de vencimento: 7 NOV 2026\nTRANSAÇÕES DE 8 SET A 7 OUT\n06 OUT •••• 1234 Estorno -R$ 5,00';
    expect(parseNubankBill(text)!.transactions[0]).toMatchObject({ type: 'income', amount: 500 });
  });

  it('carries no period start: a bill has no chosen period', () => {
    expect(bill.from).toBeUndefined();
  });

  it('refuses text that is not a Nubank bill', () => {
    expect(parseNubankBill('Data de Vencimento\n07/10/2026')).toBeNull();
    expect(parseNubankBill(build('1,00').replace(/TRANSAÇÕES DE/g, 'MOVIMENTOS'))).toBeNull();
    expect(parseNubankBill(build('1,00').replace(/Nubank/g, 'Outro'))).toBeNull();
  });

  it('marks its payment lines as card bill payments', () => {
    expect(isBillPayment('Pagamento em 06 OUT', 'income', 'credit_card')).toBe(true);
    expect(isBillPayment('Pagamento recebido', 'income', 'credit_card')).toBe(true);
    expect(isBillPayment('Crédito de estorno', 'income', 'credit_card')).toBe(false);
  });

  describe('refunded purchase', () => {
    // O estorno vem sem "•••• 1234", com a loja entre aspas e o valor numa linha à parte.
    const refunded = parseNubankBill(
      [
        'Nubank',
        'Data de vencimento: 7 NOV 2026',
        'Total a pagar R$ 12,34',
        'TRANSAÇÕES DE 8 SET A 7 OUT',
        '10 SET •••• 1234 Loja Exemplo R$ 500,00',
        '19 SET Estorno de "Loja Exemplo"',
        'Estorno referente a compra em Loja Exemplo, de valor R$',
        '500,00, realizada em 10 de setembro de 2026',
        '−R$ 500,00',
        '03 OUT Saldo restante da fatura anterior R$ 12,34',
        '05 OUT Estorno de juros da dívida encerrada −R$ 0,35',
      ].join('\n')
    )!;

    it('reads the refund as a credit and keeps the carried balance as its own row', () => {
      expect(refunded.transactions.map((t) => [t.title, t.type, t.amount])).toEqual([
        ['Loja Exemplo', 'expense', 50000],
        ['Estorno de "Loja Exemplo"', 'income', 50000],
        ['Saldo restante da fatura anterior', 'expense', 1234],
      ]);
    });
  });

  describe('carried balance', () => {
    // Fatura anterior de 1.000,00 paga em parte: 400,00 rolam, e o saldo não é gasto novo.
    const rolled = parseNubankBill(
      [
        'Nubank',
        'Data de vencimento: 7 FEV 2027',
        'Total a pagar R$ 950,00',
        'TRANSAÇÕES DE 8 JAN A 7 FEV',
        '10 JAN •••• 1234 Loja Exemplo R$ 500,00',
        '03 FEV Saldo restante da fatura anterior R$ 400,00',
        '03 FEV Juros de rotativo R$ 40,00',
        '03 FEV IOF R$ 10,00',
      ].join('\n')
    )!;

    it('keeps only interest and fees in the adjustment', () => {
      const adjustment = rolled.transactions.at(-1)!;

      expect(adjustment).toMatchObject({ title: ADJUSTMENT_TITLE, type: 'expense', amount: 5000 });
    });

    it('keeps the adjustment id so an imported bill is still recognized', () => {
      expect(rolled.transactions.at(-1)!.externalId).toBe('nubank:fatura:2027-02-07:ajuste');
    });

    it('adds no adjustment when the carried balance is the only difference', () => {
      const onlyCarried = parseNubankBill(
        [
          'Nubank',
          'Data de vencimento: 7 FEV 2027',
          'Total a pagar R$ 900,00',
          'TRANSAÇÕES DE 8 JAN A 7 FEV',
          '10 JAN •••• 1234 Loja Exemplo R$ 500,00',
          '03 FEV Saldo restante da fatura anterior R$ 400,00',
        ].join('\n')
      )!;

      // A linha segue na prévia, como movimento da fatura, para a soma bater com o total.
      expect(onlyCarried.transactions.map((t) => [t.title, t.type, t.amount])).toEqual([
        ['Loja Exemplo', 'expense', 50000],
        ['Saldo restante da fatura anterior', 'expense', 40000],
      ]);
    });
  });

  describe('company card', () => {
    // A fatura PJ cumprimenta com a raiz do CNPJ antes do nome.
    const company = parseNubankBill(`Olá, 12.345.678 Fulano\nde Tal.\n${build('400,00')}`)!;

    it('gets its own account key and ids, apart from the personal card', () => {
      const personalIds = bill.transactions.map((t) => t.externalId);
      const companyIds = company.transactions.map((t) => t.externalId);

      expect(company.accountKey).toBe('nubank:fatura:pj');
      expect(companyIds.at(-1)).toBe('nubank:fatura:pj:2026-11-07:ajuste');
      expect(companyIds.filter((id) => personalIds.includes(id))).toEqual([]);
    });

    it('has its adjustment recognized as a PDF line', () => {
      expect(isPdfExternalId(company.transactions.at(-1)!.externalId)).toBe(true);
    });

    it('keeps the personal key when the greeting has only a name', () => {
      const personal = parseNubankBill(`Olá, Fulano.\n${build('400,00')}`)!;

      expect(personal.accountKey).toBe('nubank:fatura');
    });
  });
});

describe('parseNubankBill purchase date after the due date', () => {
  const text = [
    'Nubank',
    'Data de vencimento: 7 JAN 2027',
    'TRANSAÇÕES DE 8 DEZ A 7 JAN',
    '25 JAN •••• 1234 Loja Antiga - Parcela 12/12 R$ 100,00',
    '03 JAN •••• 1234 Padaria Central R$ 8,50',
    '20 DEZ •••• 1234 Padaria Central R$ 8,50',
  ].join('\n');
  const bill = parseNubankBill(text)!;
  const byTitle = (title: string) => bill.transactions.filter((row) => row.title === title);

  it('dates the purchase in the year before the due date instead of the future', () => {
    expect(byTitle('Loja Antiga - Parcela 12/12')[0]!.date).toEqual(spMidnight('2026-01-25'));
  });

  it('does not push the coverage past the due date', () => {
    expect(bill.through).toEqual(spMidnight('2027-01-03'));
  });

  it('keeps dating purchases in the due month and in the previous month as before', () => {
    expect(byTitle('Padaria Central').map((row) => row.date)).toEqual([
      spMidnight('2027-01-03'),
      spMidnight('2026-12-20'),
    ]);
  });

  it('keeps the id the bill already had when it was imported with the wrong year', () => {
    expect(byTitle('Loja Antiga - Parcela 12/12')[0]!.externalId).toBe(
      'nubank-pdf:nubank:fatura:2027-01-25:10000:Loja Antiga - Parcela 12/12:1'
    );
    expect(byTitle('Padaria Central').map((row) => row.externalId)).toEqual([
      'nubank-pdf:nubank:fatura:2027-01-03:850:Padaria Central:1',
      'nubank-pdf:nubank:fatura:2026-12-20:850:Padaria Central:1',
    ]);
  });
});
