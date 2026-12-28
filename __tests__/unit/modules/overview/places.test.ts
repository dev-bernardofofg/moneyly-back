import { groupPlaces } from '@modules/overview/helpers/places';
import type { IPlaceRow } from '@modules/transaction';

const bought = (title: string, amount: number): IPlaceRow => ({
  title,
  type: 'expense',
  accountType: 'checking',
  amount,
});

const refunded = (title: string, amount: number): IPlaceRow => ({
  title,
  type: 'income',
  accountType: 'credit_card',
  amount,
});

describe('groupPlaces', () => {
  it('joins the rows of one place, ignoring case and accents', () => {
    const rows = [
      bought('Café Azul', 1000),
      bought('CAFE AZUL', 500),
      bought('DL*UberRides', 700),
      bought('Uber UBER *TRIP HELP.U', 800),
    ];

    expect(groupPlaces(rows)).toEqual([
      { name: 'Café Azul', amount: 1500, count: 2 },
      { name: 'Uber', amount: 1500, count: 2 },
    ]);
  });

  it('takes a card refund off the amount without counting it', () => {
    const rows = [bought('Loja Azul', 3000), refunded('Loja Azul', 1000)];

    expect(groupPlaces(rows)).toEqual([{ name: 'Loja Azul', amount: 2000, count: 1 }]);
  });

  it('takes the refund the bill import writes off its store', () => {
    const rows = [bought('Loja Exemplo', 3000), refunded('Estorno de "Loja Exemplo"', 1000)];

    expect(groupPlaces(rows)).toEqual([{ name: 'Loja Exemplo', amount: 2000, count: 1 }]);
  });

  it.each([
    [['PADARIACENTRAL', 'PadariaCentral', 'Padaria Central']],
    [['Padaria Central', 'PADARIACENTRAL', 'PadariaCentral']],
  ])('joins the glued and spaced writings of a place under the spaced name: %s', (titles) => {
    const rows = titles.map((title) => bought(title, 100));

    expect(groupPlaces(rows)).toEqual([{ name: 'Padaria Central', amount: 300, count: 3 }]);
  });

  it('ignores money received in a checking account', () => {
    const received: IPlaceRow = { ...bought('Loja Azul', 1000), type: 'income' };

    expect(groupPlaces([bought('Loja Azul', 3000), received])).toEqual([
      { name: 'Loja Azul', amount: 3000, count: 1 },
    ]);
  });

  it('drops a place with nothing left to show', () => {
    const rows = [
      bought('Loja Azul', 1000),
      refunded('Loja Azul', 1000),
      refunded('Loja Verde', 500),
    ];

    expect(groupPlaces(rows)).toEqual([]);
  });

  it('orders by amount, then name, and keeps five', () => {
    const rows = [
      bought('Fita', 100),
      bought('Bola', 300),
      bought('Dado', 200),
      bought('Cubo', 900),
      bought('Anel', 300),
      bought('Erva', 150),
    ];

    expect(groupPlaces(rows).map((place) => place.name)).toEqual([
      'Cubo',
      'Anel',
      'Bola',
      'Dado',
      'Erva',
    ]);
  });
});
