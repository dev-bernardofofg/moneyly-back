import { placeName } from '@modules/transaction/helpers/place-name';

describe('placeName', () => {
  it.each([
    ['Transferência enviada pelo Pix ANA LIMA - NU PAGAMENTOS - IP (0260)', 'Ana Lima'],
    ['Transferência enviada pelo Pix - ANA LIMA - •••.000.000-•• - BANCO X', 'Ana Lima'],
    ['Pix enviado: Cp :00000000-ANA LIMA DE SOUZA', 'Ana Lima de Souza'],
    ['Compra no debito: No estabelecimento PadariaCentral', 'Padaria Central'],
    ['Compra no débito via NuPay 99Food', '99Food'],
    ['99Food *12345678 Fulano', '99Food'],
    ['Transferência enviada pelo Pix 99 FOOD LTDA - 99PAY IP S. A. (0769)', '99Food'],
    ['DL*UberRides', 'Uber'],
    ['DL *UberRides', 'Uber'],
    ['Uber UBER *TRIP HELP.U', 'Uber'],
    ['IFD*LOJA AZUL', 'iFood'],
    ['MP *LOJAAZUL', 'Lojaazul'],
    ['ANTHROPIC* CLAUDE SUB', 'Anthropic'],
    ['YouTubePremium', 'YouTube'],
    ['GOOGLE *YouTube', 'Google'],
    ['YOUTUBE', 'YouTube'],
    ['GitHub, Inc.', 'GitHub'],
    ['GITHUB 1234567', 'GitHub'],
    ['LOJA AZUL (Parcela 02 de 05)', 'Loja Azul'],
    ['Loja Azul - Parcela 2/3', 'Loja Azul'],
    ['Pagamento de boleto efetuado ESCOLA AZUL LTDA', 'Escola Azul'],
    ['LOJA AZUL 1234567 ME', 'Loja Azul'],
    ['Resgate de empréstimo', 'Resgate de empréstimo'],
    ['Pix enviado', 'Pix enviado'],
    ['Estorno de "Loja Exemplo"', 'Loja Exemplo'],
    ['Estorno de “Loja Exemplo”', 'Loja Exemplo'],
    ['Estorno de "DL*UberRides"', 'Uber'],
    ['Pagamento de boleto efetuado', 'Pagamento de boleto efetuado'],
    ['Transferência enviada pelo Pix', 'Transferência enviada pelo Pix'],
    ['Transferência enviada pelo Pix - ANA LIMA', 'Ana Lima'],
  ])('reads "%s" as "%s"', (title, name) => {
    expect(placeName(title)).toBe(name);
  });

  it.each(['12345678', '*LOJA AZUL', 'LTDA', '(Parcela 1 de 2)'])(
    'keeps the title "%s" when nothing is left of it',
    (title) => {
      expect(placeName(title)).toBe(title);
    }
  );

  it.each([
    ['PadariaCentral', 'Padaria Central'],
    ['MariaSilveiraDa', 'Maria Silveira da'],
    ['KaBuM', 'KaBuM'],
    ['McDonalds', 'McDonalds'],
    ['iPhone Store', 'iPhone Store'],
  ])('splits "%s" only into whole words: "%s"', (title, name) => {
    expect(placeName(title)).toBe(name);
  });

  it.each([
    ['Transferência enviada pelo Pix 12.345.678 ANA LIMA - NU PAGAMENTOS - IP', 'Ana Lima'],
    ['Transferência enviada pelo Pix Ana Lima (Transferência', 'Ana Lima'],
    ['LOJA AZUL S A', 'Loja Azul'],
    ['LOJA AZUL S.A.', 'Loja Azul'],
    ['LOJA AZUL S/A', 'Loja Azul'],
    ['LOJA AZUL SA', 'Loja Azul'],
    ['Transferência enviada pelo Pix ANA LIMA SA - BANCO X', 'Ana Lima Sa'],
    ['Pix enviado: Cp :00000000-ANA LIMA SA', 'Ana Lima Sa'],
    ['PIX ENVIADO ANA LIMA', 'Ana Lima'],
    ['C&A', 'C&A'],
    ['LOJA C&A', 'Loja C&A'],
    ['J.R. MERCADO', 'J.R. Mercado'],
    ['PAES E DOCES', 'Paes e Doces'],
    ['LOJA AZUL - LTDA', 'Loja Azul'],
    ['LOJA AZUL S. A.', 'Loja Azul'],
    ['AMAZON.COM', 'Amazon.com'],
    ['J.R. LANCHES', 'J.R. Lanches'],
    ['Pix recebido: 00000 123456789 ANA LIMA', 'Ana Lima'],
    ['Pix recebido: Cp :00000000-12.345.678 ANA LIMA', 'Ana Lima'],
    ['Estorno - Compra no débito LOJA AZUL', 'Loja Azul'],
    ['Estorno - Compra no débito via NuPay 99Food', '99Food'],
  ])('cleans "%s" into "%s"', (title, name) => {
    expect(placeName(title)).toBe(name);
  });
});
