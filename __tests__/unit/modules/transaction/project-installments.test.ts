import { spMidnight } from '@core/helpers/dates';
import {
  groupSeries,
  projectCardInstallments,
  projectInstallments,
  toBillLines,
  toInstallmentLines,
} from '@modules/transaction/helpers/project-installments';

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

  it('does not take an old finished purchase for the previous installment of a repurchase', () => {
    const finished = [
      ...['2027-01', '2027-02', '2027-03', '2027-04', '2027-05'],
      ...['2027-06', '2027-07', '2027-08', '2027-09', '2027-10'],
    ].map((month, index) => store(index + 1, month));
    const repurchase = [
      store(2, '2027-11'),
      store(3, '2027-12'),
      store(8, '2027-12'),
      store(9, '2027-12'),
      store(10, '2027-12'),
    ];

    expect(dues([...finished, ...repurchase])).toHaveLength(4);
  });

  it('finds the previous bill of a card due at the end of the month', () => {
    const endOfMonth = (n: number, day: string) => ({
      ...store(n, '2027-01'),
      due: spMidnight(day),
      dueDay: 31,
    });
    const lines = [
      endOfMonth(2, '2027-01-31'),
      endOfMonth(3, '2027-02-28'),
      endOfMonth(1, '2027-02-28'),
    ];

    expect(dues(lines)).toHaveLength(16);
  });

  it('ignores a mark with more than three digits', () => {
    expect(dues([line('Loja - Parcela 1/100000', '2027-01')]).length).toBe(0);
    expect(dues([line('Loja (Parcela 1000 de 1001)', '2027-01')]).length).toBe(0);
  });

  it('reads the Inter mark in the middle of the title', () => {
    const inter = line('PIX CRED PARCELADO (Parcela 01 de 03) FULANO DE TAL', '2027-01');

    expect(dues([inter])).toHaveLength(2);
  });

  it('does not project an installment already posted after the last bill', () => {
    const bill = [line('Loja - Parcela 1/3', '2027-01'), line('Loja - Parcela 2/3', '2027-02')];
    const posted = [line('Loja - Parcela 3/3', '2027-03')];

    expect(projectInstallments(bill, posted)).toEqual([]);
  });

  it('keeps projecting the installments after the posted one, each in its own bill', () => {
    const bill = [line('Loja - Parcela 2/5', '2027-01')];
    const posted = [line('Loja - Parcela 3/5', '2027-02')];

    expect(projectInstallments(bill, posted).map((p) => p.due)).toEqual(
      ['2027-03', '2027-04'].map(due)
    );
  });

  it('discounts one projection per posted line when two equal purchases run together', () => {
    const bill = [line('Loja - Parcela 2/3', '2027-01'), line('Loja - Parcela 2/3', '2027-01')];
    const posted = [line('Loja - Parcela 3/3', '2027-02')];

    expect(projectInstallments(bill, posted)).toHaveLength(1);
  });

  it('discounts the posted line from the purchase that is due in its bill', () => {
    const bill = [line('Loja - Parcela 2/3', '2027-01'), line('Loja - Parcela 1/3', '2027-01')];
    const posted = [line('Loja - Parcela 3/3', '2027-02')];

    // A 3/3 de fevereiro é da compra mais antiga: a nova ainda deve a 2/3 e a 3/3.
    expect(projectInstallments(bill, posted).map((p) => p.due)).toEqual(
      ['2027-02', '2027-03'].map(due)
    );
  });

  it('ignores a posted line with another amount', () => {
    const bill = [line('Loja - Parcela 2/3', '2027-02')];

    expect(projectInstallments(bill, [line('Loja - Parcela 3/3', '2027-03', 50000)])).toHaveLength(
      1
    );
  });

  it('ignores a posted line of another purchase', () => {
    const bill = [line('Loja - Parcela 2/3', '2027-02')];

    expect(projectInstallments(bill, [line('Mercado - Parcela 3/3', '2027-03')])).toHaveLength(1);
  });

  it('ignores a posted line that is not in the bill of its installment', () => {
    const bill = [line('Loja - Parcela 2/3', '2027-02')];
    const oldBill = line('Loja - Parcela 3/3', '2027-01');
    const laterBill = line('Loja - Parcela 3/3', '2027-04');

    expect(projectInstallments(bill, [oldBill, laterBill])).toHaveLength(1);
  });

  describe('projectCardInstallments', () => {
    const cards = [{ id: 'c', dueDay: 5 }];
    const row = (externalId: string | null, title: string, month: string) => ({
      accountId: 'c',
      externalId,
      title,
      amount: 10000,
      categoryId: 'k',
      categoryName: 'Compras',
      due: due(month),
    });

    it('does not project the installment that an OFX file already brought', () => {
      const rows = [
        row('nubank-pdf:a', 'Loja - Parcela 2/3', '2027-01'),
        row('card:1:f1', 'Loja - Parcela 3/3', '2027-02'),
      ];

      expect(projectCardInstallments(rows, cards)).toEqual([]);
    });

    it('projects only from PDF bill lines', () => {
      const rows = [
        row('inter-pdf:a', 'Loja - Parcela 2/3', '2027-01'),
        row('card:1:f1', 'Curso - Parcela 1/6', '2027-01'),
        row(null, 'Academia - Parcela 1/6', '2027-01'),
      ];

      expect(projectCardInstallments(rows, cards).map((p) => p.due)).toEqual([due('2027-02')]);
    });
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
        title: 'Loja',
        number: 3,
        total: 3,
      },
    ]);
  });
});

describe('toBillLines', () => {
  const row = {
    accountId: 'c',
    externalId: null,
    title: 'Loja',
    amount: 10000,
    categoryId: 'k',
    categoryName: 'Compras',
    due: due('2027-03'),
  };

  it('takes the bill of the row and the due day of its card', () => {
    expect(toBillLines([row], [{ id: 'c', dueDay: 5 }])).toEqual([{ ...row, dueDay: 5 }]);
  });

  it('drops the row of a card without due day', () => {
    expect(toBillLines([row], [{ id: 'c', dueDay: null }])).toEqual([]);
  });
});

describe('toInstallmentLines', () => {
  it('reads the number and total and takes the mark out of the title', () => {
    const lines = [line('Loja - Parcela 2/3', '2027-01'), line('Padaria Central', '2027-01')];

    expect(toInstallmentLines(lines)).toEqual([
      { ...line('Loja - Parcela 2/3', '2027-01'), title: 'Loja', number: 2, total: 3 },
    ]);
  });
});

describe('groupSeries', () => {
  it('keeps purchases of the same store and length apart when the amount differs', () => {
    const cheap = { accountId: 'c', title: 'Loja', total: 3, amount: 10000 };
    const dear = { accountId: 'c', title: 'Loja', total: 3, amount: 30000 };

    expect(groupSeries([dear, cheap, cheap])).toEqual([[cheap, cheap], [dear]]);
  });
});
