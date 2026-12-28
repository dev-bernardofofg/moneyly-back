import { spMidnight as day } from '@core/helpers/dates';
import { isPartialStart, lateStatementThrough } from '@modules/overview/helpers/comparable-periods';
import type { IStatementAccount } from '@modules/overview/overview.types';

const period = { startDate: day('2026-11-05'), endDate: day('2026-12-05') };

const checking = (through: string | null, id = 'checking'): IStatementAccount => {
  const account: IStatementAccount = {
    id,
    type: 'checking',
    isActive: true,
    closingDay: null,
    dueDay: null,
    dataThrough: null,
    lastImportDueDate: null,
  };
  if (through) account.dataThrough = day(through);
  return account;
};

const card = (through: string, lastDue: string | null): IStatementAccount => {
  const account: IStatementAccount = {
    ...checking(through, 'card'),
    type: 'credit_card',
    closingDay: 25,
    dueDay: 5,
  };
  if (lastDue) account.lastImportDueDate = day(lastDue);
  return account;
};

const lateThrough = (accounts: IStatementAccount[], used = ['checking']) =>
  lateStatementThrough({ period, accounts, usedAccountIds: new Set(used) });

describe('isPartialStart', () => {
  const start = day('2026-09-05');

  it('is partial when the first expense comes in the next month', () => {
    expect(isPartialStart(start, day('2026-10-01'))).toBe(true);
  });

  it('is partial when the first expense comes 8 days after the start', () => {
    expect(isPartialStart(start, day('2026-09-13'))).toBe(true);
  });

  it('still counts when the first expense comes 7 days after the start', () => {
    expect(isPartialStart(start, day('2026-09-12'))).toBe(false);
  });

  it('is not partial without a checking expense to prove it', () => {
    expect(isPartialStart(start, null)).toBe(false);
  });
});

describe('lateStatementThrough', () => {
  it('flags a used checking account that stops more than 3 days before the last day', () => {
    expect(lateThrough([checking('2026-11-30')])).toEqual(day('2026-11-30'));
  });

  it('accepts a used checking account that stops 3 days before the last day', () => {
    expect(lateThrough([checking('2026-12-01')])).toBeNull();
  });

  it('ignores an active checking account without use in the period', () => {
    expect(lateThrough([checking('2026-10-01')], [])).toBeNull();
  });

  it('ignores a used checking account that never imported', () => {
    expect(lateThrough([checking(null)])).toBeNull();
  });

  it('ignores a removed account', () => {
    expect(lateThrough([{ ...checking('2026-10-01'), isActive: false }])).toBeNull();
  });

  it('ignores a savings account', () => {
    expect(lateThrough([{ ...checking('2026-10-01'), type: 'savings' }])).toBeNull();
  });

  it('accepts a card with the bill of the period imported, whatever its last purchase', () => {
    expect(lateThrough([card('2026-11-20', '2026-12-05')], [])).toBeNull();
  });

  it('takes a file due one day before the day of the card as the imported bill', () => {
    expect(lateThrough([card('2026-10-25', '2026-12-04')], [])).toBeNull();
  });

  it('keeps a bill imported before the due day of the card moved forward', () => {
    const account = { ...card('2026-10-25', '2026-12-05'), dueDay: 10 };

    expect(lateThrough([account], [])).toBeNull();
  });

  it('flags a card without the bill of the period, even without use in it', () => {
    expect(lateThrough([card('2026-10-25', '2026-11-05')], [])).toEqual(day('2026-10-25'));
  });

  it('accepts a card whose data reaches the eve of the closing', () => {
    expect(lateThrough([card('2026-11-24', null)], [])).toBeNull();
  });

  it('accepts a card whose data stops 3 days before the closing', () => {
    expect(lateThrough([card('2026-11-22', null)], [])).toBeNull();
  });

  it('flags a card whose data stops 4 days before the closing', () => {
    expect(lateThrough([card('2026-11-21', null)], [])).toEqual(day('2026-11-21'));
  });

  it('reads an instant late at night as the São Paulo day before', () => {
    // 02:00 UTC de 01/12 ainda é 30/11 em São Paulo.
    const account = { ...checking(null), dataThrough: new Date('2026-12-01T02:00:00.000Z') };

    expect(lateThrough([account])).toEqual(day('2026-11-30'));
  });

  it('ignores a card without a closing day', () => {
    const account = { ...card('2026-10-25', null), closingDay: null };

    expect(lateThrough([account])).toBeNull();
  });

  it('ignores a card that does not close in the period', () => {
    const late = lateStatementThrough({
      period: { startDate: day('2026-11-05'), endDate: day('2026-11-20') },
      accounts: [card('2026-10-01', null)],
      usedAccountIds: new Set<string>(),
    });

    expect(late).toBeNull();
  });

  it('returns the oldest date among the late accounts', () => {
    const accounts = [checking('2026-11-30'), checking('2026-11-20', 'other')];

    expect(lateThrough(accounts, ['checking', 'other'])).toEqual(day('2026-11-20'));
  });
});

describe('lateStatementThrough with two closings in the period', () => {
  // Fecha no dia 5: o período pega os fechamentos de 05/11 e 05/12.
  const longPeriod = { startDate: day('2026-11-05'), endDate: day('2026-12-07') };

  const lateInLong = (through: string, lastDue: string | null) =>
    lateStatementThrough({
      period: longPeriod,
      accounts: [{ ...card(through, lastDue), closingDay: 5, dueDay: 15 }],
      usedAccountIds: new Set<string>(),
    });

  it('flags a card with no bill imported', () => {
    expect(lateInLong('2026-10-10', null)).toEqual(day('2026-10-10'));
  });

  it('flags a card with only the first bill imported', () => {
    expect(lateInLong('2026-11-04', '2026-11-15')).toEqual(day('2026-11-04'));
  });

  it('accepts a card with the last bill imported', () => {
    expect(lateInLong('2026-12-04', '2026-12-15')).toBeNull();
  });
});
