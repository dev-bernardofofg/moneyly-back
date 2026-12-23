import { spMidnight } from '@core/helpers/dates';
import { billCoveredThrough } from '@modules/transaction/helpers/bill-coverage';

const CARD = { type: 'credit_card' as const, closingDay: 25, dueDay: 5 };

describe('billCoveredThrough', () => {
  afterEach(() => jest.useRealTimers());

  it('covers the card up to the day before the bill closes', () => {
    expect(billCoveredThrough(CARD, spMidnight('2026-10-05'))).toEqual(spMidnight('2026-09-24'));
  });

  it('uses the card due day when the file due date was moved by a weekend', () => {
    expect(billCoveredThrough(CARD, spMidnight('2026-10-07'))).toEqual(spMidnight('2026-09-24'));
  });

  it('crosses the year when the bill closes in December', () => {
    expect(billCoveredThrough(CARD, spMidnight('2026-01-05'))).toEqual(spMidnight('2025-12-24'));
  });

  it('handles a closing day on the first of the month', () => {
    const card = { ...CARD, closingDay: 1, dueDay: 10 };

    expect(billCoveredThrough(card, spMidnight('2026-10-10'))).toEqual(spMidnight('2026-09-30'));
  });

  it('never goes past today', () => {
    jest.useFakeTimers({ now: new Date('2026-09-10T15:00:00Z') });

    expect(billCoveredThrough(CARD, spMidnight('2026-10-05'))).toEqual(spMidnight('2026-09-10'));
  });

  it('returns null for a card without closing day or for a checking account', () => {
    expect(billCoveredThrough({ ...CARD, closingDay: null }, spMidnight('2026-10-05'))).toBeNull();
    expect(
      billCoveredThrough({ ...CARD, type: 'checking' as never }, spMidnight('2026-10-05'))
    ).toBeNull();
  });
});
