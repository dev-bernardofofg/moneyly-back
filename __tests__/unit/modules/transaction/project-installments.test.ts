import { spMidnight } from '@core/helpers/dates';
import { projectInstallments } from '@modules/transaction/helpers/project-installments';

const due = (month: string) => spMidnight(`${month}-05`);
const line = (title: string, month: string, amount = 10000) => ({
  accountId: 'c',
  title,
  amount,
  categoryId: 'k',
  categoryName: 'Compras',
  due: due(month),
  dueDay: 5,
});
const store = (n: number, month: string) => line(`Loja - Parcela ${n}/10`, month);
const dues = (lines: ReturnType<typeof line>[]) => projectInstallments(lines).map((p) => p.due);

const january = [store(2, '2027-01')];
const february = [
  ...january,
  store(3, '2027-02'),
  store(8, '2027-02'),
  store(9, '2027-02'),
  store(10, '2027-02'),
];
const march = [...february, store(4, '2027-03')];

describe('projectInstallments', () => {
  it('projects the remaining installments, one per bill', () => {
    expect(dues(january)).toHaveLength(8);
    expect(dues(january)[0]).toEqual(due('2027-02'));
    expect(dues(january)[7]).toEqual(due('2027-09'));
  });

  it('does not project anticipated installments, in the same bill or later', () => {
    expect(dues(february)).toEqual(['2027-03', '2027-04', '2027-05', '2027-06'].map(due));
    expect(dues(march)).toEqual(['2027-04', '2027-05', '2027-06'].map(due));
  });

  it('does not project a purchase that left the last bill', () => {
    expect(dues([...january, line('Padaria Central', '2027-02')])).toEqual([]);
  });

  it('projects two equal purchases of the same bill twice', () => {
    const twice = [line('Loja - Parcela 2/3', '2027-01'), line('Loja - Parcela 2/3', '2027-01')];

    expect(dues(twice)).toHaveLength(2);
  });

  it('projects both equal purchases started in different months', () => {
    expect(dues([store(2, '2027-01'), store(3, '2027-02'), store(1, '2027-02')])).toHaveLength(16);
  });

  it('treats a different amount as another purchase', () => {
    const lines = [store(2, '2027-01'), line('Loja - Parcela 8/10', '2027-01', 30000)];

    expect(dues(lines)).toHaveLength(10);
  });

  it('keeps the series together despite the extra cents of the first installment', () => {
    const first = line('Loja - Parcela 1/10', '2027-01', 10009);
    const lines = [first, store(2, '2027-02'), store(9, '2027-02'), store(10, '2027-02')];

    expect(dues(lines)).toHaveLength(6);
    // Na mesma fatura, só a tolerância faz a 9 ser antecipação da compra da 1.
    const earlier = line('Padaria Central', '2026-12');
    expect(dues([earlier, first, store(9, '2027-01')])).toHaveLength(8);
  });

  it('does not discount a repurchase with the anticipations of the old purchase', () => {
    const lines = [
      ...march,
      store(5, '2027-04'),
      store(6, '2027-05'),
      store(7, '2027-06'),
      store(1, '2027-07'),
    ];

    expect(dues(lines)).toHaveLength(9);
  });

  it('leaves to each purchase an anticipation it can use', () => {
    // A compra de janeiro aceita as duas antecipações; a de junho, só a de julho.
    const lines = [
      store(1, '2027-01'),
      store(2, '2027-02'),
      store(10, '2027-07'),
      store(10, '2027-02'),
      store(3, '2027-03'),
      store(4, '2027-04'),
      store(5, '2027-05'),
      store(6, '2027-06'),
      store(1, '2027-06'),
      store(7, '2027-07'),
      store(2, '2027-07'),
    ];

    expect(dues(lines)).toHaveLength(9);
  });

  it('treats no line of the first imported bill as anticipated', () => {
    const firstBill = [store(2, '2027-01'), store(5, '2027-01')];

    expect(dues(firstBill)).toHaveLength(13);
    expect(dues([...firstBill, store(3, '2027-02'), store(6, '2027-02')])).toHaveLength(11);
  });

  it('reads the Inter mark in the middle of the title', () => {
    const inter = line('PIX CRED PARCELADO (Parcela 01 de 03) FULANO DE TAL', '2027-01');

    expect(dues([inter])).toHaveLength(2);
  });

  it('takes the amount and category of the current line', () => {
    const lines = [{ ...line('Loja - Parcela 2/3', '2027-01', 12345), categoryId: 'x' }];

    expect(projectInstallments(lines)).toEqual([
      {
        accountId: 'c',
        due: due('2027-02'),
        amount: 12345,
        categoryId: 'x',
        categoryName: 'Compras',
      },
    ]);
  });
});
