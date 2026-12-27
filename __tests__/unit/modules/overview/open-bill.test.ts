import { spMidnight } from '@core/helpers/dates';
import {
  firstOwedDueOf,
  openBillCandidates,
  pickOpenBill,
  previousDueOf,
} from '@modules/overview/helpers/open-bill';

const day = (value: string) => spMidnight(value);
const candidate = (due: string, paid = false, total = 10000) => ({ due: day(due), paid, total });
const today = day('2026-12-14');
// Extrato ainda antes dos vencimentos vencidos usados abaixo.
const coverage = day('2026-12-01');

describe('pickOpenBill', () => {
  it('keeps the bill of the period while it is not paid', () => {
    const list = [candidate('2027-01-04'), candidate('2027-02-04')];

    expect(pickOpenBill(list, today, coverage).due).toEqual(day('2027-01-04'));
  });

  it('moves to the next bill when the bill of the period is paid', () => {
    const list = [candidate('2026-12-07', true), candidate('2027-01-07')];

    expect(pickOpenBill(list, today, coverage).due).toEqual(day('2027-01-07'));
  });

  it('skips every paid bill in a row', () => {
    const list = [
      candidate('2026-12-07', true),
      candidate('2027-01-07', true),
      candidate('2027-02-07'),
    ];

    expect(pickOpenBill(list, today, coverage).due).toEqual(day('2027-02-07'));
  });

  it('keeps an overdue bill that still has an amount', () => {
    const list = [candidate('2026-12-07'), candidate('2027-01-07')];

    expect(pickOpenBill(list, today, coverage).due).toEqual(day('2026-12-07'));
  });

  it('skips an overdue bill that the statement already covers', () => {
    const list = [candidate('2026-12-07'), candidate('2027-01-07')];

    expect(pickOpenBill(list, today, day('2026-12-07')).due).toEqual(day('2027-01-07'));
    expect(pickOpenBill(list, today, day('2026-12-10')).due).toEqual(day('2027-01-07'));
  });

  it('keeps an overdue bill the statement has not reached yet', () => {
    const list = [candidate('2026-12-07'), candidate('2027-01-07')];

    expect(pickOpenBill(list, today, day('2026-12-06')).due).toEqual(day('2026-12-07'));
  });

  it('keeps a bill due today even when the statement is ahead of it', () => {
    const list = [candidate('2026-12-14', false, 0), candidate('2027-01-14')];

    expect(pickOpenBill(list, today, day('2026-12-14')).due).toEqual(day('2026-12-14'));
  });

  it('skips an overdue bill with nothing to pay', () => {
    const list = [candidate('2026-12-07', false, 0), candidate('2027-01-07', false, 0)];

    expect(pickOpenBill(list, today, coverage).due).toEqual(day('2027-01-07'));
  });

  it('keeps a bill due today with nothing to pay', () => {
    const list = [candidate('2026-12-14', false, 0), candidate('2027-01-14')];

    expect(pickOpenBill(list, today, coverage).due).toEqual(day('2026-12-14'));
  });

  it('returns the last candidate when all of them are paid', () => {
    const list = [candidate('2026-12-07', true), candidate('2027-01-07', true)];

    expect(pickOpenBill(list, today, coverage).due).toEqual(day('2027-01-07'));
  });
});

describe('openBillCandidates', () => {
  const card = { id: 'c', dueDay: 31 };

  it('lists twelve monthly due dates, on the last day when the month is short', () => {
    const list = openBillCandidates(card, day('2027-01-31'), [], []);

    expect(list).toHaveLength(12);
    expect(list.slice(0, 3).map(({ due }) => due)).toEqual(
      ['2027-01-31', '2027-02-28', '2027-03-31'].map(day)
    );
  });

  it('fills paid and total from the payments and bills of the same card and due date', () => {
    const bills = [
      { accountId: 'c', due: day('2027-01-31'), amount: 7000 },
      { accountId: 'c', due: day('2027-01-31'), amount: 3000 },
      { accountId: 'other', due: day('2027-01-31'), amount: 99999 },
    ];
    const payments = [
      { accountId: 'c', dueDate: day('2027-02-28') },
      { accountId: 'other', dueDate: day('2027-01-31') },
    ];

    const [first, second] = openBillCandidates(card, day('2027-01-31'), bills, payments);

    expect(first).toEqual({ due: day('2027-01-31'), paid: false, total: 10000 });
    expect(second).toEqual({ due: day('2027-02-28'), paid: true, total: 0 });
  });

  it('goes back to the due day of the card after a month that cut it short', () => {
    const list = openBillCandidates(card, day('2027-02-28'), [], []);

    expect(list[1]!.due).toEqual(day('2027-03-31'));
  });
});

describe('previousDueOf', () => {
  it('returns the due date of the month before', () => {
    expect(previousDueOf({ dueDay: 4 }, day('2027-01-04'))).toEqual(day('2026-12-04'));
  });

  it('uses the last day when the month before is too short for the due day', () => {
    expect(previousDueOf({ dueDay: 31 }, day('2027-03-31'))).toEqual(day('2027-02-28'));
  });
});

describe('firstOwedDueOf', () => {
  it('returns the bill before the first due date of the period', () => {
    expect(firstOwedDueOf({ dueDay: 4 }, day('2026-12-01'))).toEqual(day('2026-11-04'));
    expect(firstOwedDueOf({ dueDay: 4 }, day('2026-12-10'))).toEqual(day('2026-12-04'));
  });
});
