import { placeName } from '@modules/overview/helpers/place-name';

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
});
