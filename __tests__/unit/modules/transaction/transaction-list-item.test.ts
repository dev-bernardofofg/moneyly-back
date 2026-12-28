import { toTransactionListItem } from '@modules/transaction/helpers/transaction-list-item';
import type { ITransactionListRow } from '@modules/transaction/transaction.types';

const row = (changes: Partial<ITransactionListRow> = {}): ITransactionListRow => ({
  id: 'tx-1',
  periodId: 'dec',
  recurringTransactionId: null,
  overtimeRecordId: null,
  accountId: 'chk',
  type: 'expense',
  title: 'DL *UberRides',
  amount: 1500,
  description: null,
  date: new Date('2026-12-05T03:00:00.000Z'),
  createdAt: new Date('2026-12-05T03:00:00.000Z'),
  updatedAt: new Date('2026-12-05T03:00:00.000Z'),
  category: { id: 'k', name: 'Transporte' },
  externalId: 'bank:1',
  titleEdited: false,
  billDueDate: null,
  tags: [],
  ...changes,
});

describe('toTransactionListItem', () => {
  it('cleans the title of an imported row and keeps the original', () => {
    const item = toTransactionListItem(row());

    expect(item.displayTitle).toBe('Uber');
    expect(item.title).toBe('DL *UberRides');
  });

  it.each([
    ['typed in the app', { externalId: null }],
    ['edited after the import', { titleEdited: true }],
  ])('keeps the title %s as the person wrote it', (_, changes) => {
    const title = 'Pix enviado: Uber do aniversário - Parcela 2/3';
    const item = toTransactionListItem(row({ ...changes, title }));

    expect(item.displayTitle).toBe(title);
    expect(item.paymentMethod).toBeNull();
    expect(item.installment).toBeNull();
  });

  it.each([
    ['Transferência enviada pelo Pix ANA LIMA - BANCO X', 'pix'],
    ['Transferência recebida pelo Pix ANA LIMA - BANCO X', 'pix'],
    ['Pix enviado: Cp :00000000-ANA LIMA', 'pix'],
    ['Pix recebido: 00000 123456789 ANA LIMA', 'pix'],
    ['Compra no debito: No estabelecimento LOJA AZUL', 'debit'],
    ['Compra no débito via NuPay LOJA AZUL', 'debit'],
    ['Pagamento de boleto efetuado ESCOLA AZUL', 'boleto'],
    ['Estorno - Compra no débito LOJA AZUL', 'refund'],
    ['Estorno de "Loja Azul"', 'refund'],
    ['Transferência Recebida ANA LIMA - BANCO X', null],
    ['PIX CRED PARCELADO (Parcela 02 de 03)', null],
    ['LOJA AZUL', null],
  ])('reads how "%s" was paid as %s', (title, paymentMethod) => {
    expect(toTransactionListItem(row({ title })).paymentMethod).toBe(paymentMethod);
  });

  it('reads the installment of an imported title', () => {
    const item = toTransactionListItem(row({ title: 'LOJA AZUL (Parcela 02 de 05)' }));

    expect(item.installment).toEqual({ number: 2, total: 5 });
    expect(item.displayTitle).toBe('Loja Azul');
  });

  it('has no installment without the mark', () => {
    expect(toTransactionListItem(row()).installment).toBeNull();
  });

  it('returns the bill and the tags, and hides the import columns', () => {
    const billDueDate = new Date('2027-01-07T03:00:00.000Z');
    const item = toTransactionListItem(row({ billDueDate, tags: ['viagem'] }));

    expect(item).toMatchObject({ billDueDate, tags: ['viagem'] });
    expect(item).not.toHaveProperty('externalId');
    expect(item).not.toHaveProperty('titleEdited');
  });
});
