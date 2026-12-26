import { buildFreeBalanceEvents } from '@modules/overview/helpers/free-balance-events';

const sp = (value: string) => new Date(`${value}T03:00:00.000Z`);
const cards = new Map([['card-1', 'Crédito Nubank']]);

describe('buildFreeBalanceEvents', () => {
  it('lists incomes, expenses and card bills by date', () => {
    const events = buildFreeBalanceEvents(
      [
        {
          type: 'expense',
          amount: 26600,
          date: sp('2026-12-30'),
          name: 'Aluguel',
          accountId: 'c1',
        },
        { type: 'income', amount: 21000, date: sp('2026-12-28'), name: 'Freela', accountId: 'c1' },
      ],
      [{ accountId: 'card-1', due: sp('2027-01-04'), amount: 19448 }],
      cards
    );

    expect(events.map(({ kind, name, amount }) => [kind, name, amount])).toEqual([
      ['income', 'Freela', 21000],
      ['recurring_expense', 'Aluguel', 26600],
      ['card_bill', 'Crédito Nubank', 19448],
    ]);
    expect(events[0]!.date).toBe('2026-12-28T03:00:00.000Z');
  });

  it('joins the amounts of a card due on the same day and drops empty bills', () => {
    const due = sp('2027-01-04');
    const events = buildFreeBalanceEvents(
      [],
      [
        { accountId: 'card-1', due, amount: 100 },
        { accountId: 'card-1', due, amount: 50 },
        { accountId: 'card-1', due: sp('2027-02-04'), amount: 0 },
      ],
      cards
    );

    expect(events).toEqual([
      {
        date: due.toISOString(),
        kind: 'card_bill',
        name: 'Crédito Nubank',
        amount: 150,
        accountId: 'card-1',
      },
    ]);
  });
});
