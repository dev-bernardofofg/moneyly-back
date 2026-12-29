import { recurrenceKey, titleKey } from '@modules/transaction/helpers/title-key';

describe('titleKey', () => {
  it('gives the same key to a Pix written by two banks', () => {
    const short = titleKey('Pix enviado: Cp :12345678-LOJA AZUL');
    const long = titleKey('Transferência enviada pelo Pix LOJA AZUL - BANCO X S.A. (0001)');

    expect(short).toBe('loja azul');
    expect(long).toBe(short);
  });

  it('ignores the card intermediary and the words with digits', () => {
    expect(titleKey('DL*Musica P47F6')).toBe('musica');
    expect(titleKey('EBN*MUSICA')).toBe('musica');
  });

  it('drops accents and symbols and joins the spaces', () => {
    expect(titleKey('Energia  Elétrica & Gás')).toBe('energia eletrica gas');
  });

  it('is empty when no letter is left', () => {
    expect(titleKey('12345')).toBe('');
  });
});

describe('recurrenceKey', () => {
  it('uses the stored statement key', () => {
    expect(recurrenceKey({ statementKey: 'loja azul', title: 'Mensalidade' })).toBe('loja azul');
  });

  it('falls back to the key of the title typed by hand', () => {
    expect(recurrenceKey({ statementKey: null, title: 'Música' })).toBe('musica');
  });
});
