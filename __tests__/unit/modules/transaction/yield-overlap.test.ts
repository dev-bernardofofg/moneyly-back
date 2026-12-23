import { spMidnight } from '@core/helpers/dates';
import { remainingYield } from '@modules/transaction/helpers/yield-overlap';

const idOf = (day: string) => `nubank:conta:12345-6:rendimento:${day}`;
const row = (day: string, amount: number) => ({
  externalId: idOf(day),
  type: 'income' as const,
  amount,
  date: spMidnight(day),
  title: 'Rendimento da conta',
});
const FROM = spMidnight('2026-12-01');

describe('remainingYield', () => {
  it('keeps the whole yield when nothing overlaps', () => {
    expect(remainingYield(row('2026-12-14', 210), FROM, [])).toBe(210);
  });

  it('keeps only the difference of a longer export over a shorter one', () => {
    const previous = [{ externalId: idOf('2026-12-07'), amount: 100 }];

    expect(remainingYield(row('2026-12-14', 210), FROM, previous)).toBe(110);
  });

  it('subtracts every earlier yield that ends inside the period', () => {
    const previous = [
      { externalId: idOf('2026-12-07'), amount: 100 },
      { externalId: idOf('2026-12-10'), amount: 50 },
    ];

    expect(remainingYield(row('2026-12-14', 300), FROM, previous)).toBe(150);
  });

  it('ignores a yield that ended before the period began', () => {
    const previous = [{ externalId: idOf('2026-11-30'), amount: 400 }];

    expect(remainingYield(row('2026-12-14', 210), FROM, previous)).toBe(210);
  });

  it('ignores a yield of the same end, which the id already recognizes', () => {
    const previous = [{ externalId: idOf('2026-12-14'), amount: 210 }];

    expect(remainingYield(row('2026-12-14', 210), FROM, previous)).toBe(210);
  });

  it('returns zero or less when the period was already counted', () => {
    const previous = [{ externalId: idOf('2026-12-07'), amount: 210 }];

    expect(remainingYield(row('2026-12-14', 210), FROM, previous)).toBe(0);
  });
});
