import { spMidnight } from '@core/helpers/dates';
import { limitImportRows } from '@modules/transaction/helpers/import-row-limits';
import type { OfxTransaction } from '@modules/transaction/transaction.types';

const row = (overrides: Partial<OfxTransaction> = {}): OfxTransaction => ({
  externalId: 'bank:acct:1',
  type: 'expense',
  amount: 1000,
  date: spMidnight('2026-10-05'),
  title: 'Padaria',
  ...overrides,
});

describe('limitImportRows', () => {
  it('keeps rows that the confirmation accepts', () => {
    const rows = [row(), row({ externalId: 'bank:acct:2', amount: 999999999 })];

    expect(limitImportRows(rows)).toEqual({ rows, discarded: 0 });
  });

  it.each([
    ['amount above the limit', { amount: 1000000000 }],
    ['amount of zero', { amount: 0 }],
    ['non-integer amount', { amount: 10.5 }],
    ['non-finite amount', { amount: Number.POSITIVE_INFINITY }],
    ['invalid date', { date: new Date(Number.NaN) }],
    ['date far in the past', { date: spMidnight('1900-01-01') }],
    ['empty title', { title: '   ' }],
  ])('discards a row with %s without dropping the others', (_name, overrides) => {
    const good = row({ externalId: 'bank:acct:2' });

    const result = limitImportRows([row(overrides), good]);

    expect(result).toEqual({ rows: [good], discarded: 1 });
  });

  it('removes NUL from the title and from the id, which PostgreSQL refuses in text', () => {
    const [clean] = limitImportRows([
      row({ externalId: 'bank:a\u0000cct:1', title: 'Lo\u0000ja' }),
    ]).rows;

    expect(clean).toMatchObject({ externalId: 'bank:acct:1', title: 'Loja' });
  });

  it('cuts a title longer than the confirmation accepts', () => {
    const [cut] = limitImportRows([row({ title: 'x'.repeat(150) })]).rows;

    expect(cut!.title).toHaveLength(100);
  });

  it('shortens an id above 200 characters with a stable hash', () => {
    const long = `bank:acct:${'f'.repeat(300)}`;

    const first = limitImportRows([row({ externalId: long })]).rows[0]!.externalId;
    const again = limitImportRows([row({ externalId: long })]).rows[0]!.externalId;
    const other = limitImportRows([row({ externalId: `${long}x` })]).rows[0]!.externalId;

    expect(first).toHaveLength(200);
    expect(first).toBe(again);
    expect(first).not.toBe(other);
    expect(first.startsWith('bank:acct:')).toBe(true);
  });

  it('never changes an id that already fits', () => {
    const id = `inter-pdf:${'a'.repeat(190)}`;

    expect(limitImportRows([row({ externalId: id })]).rows[0]!.externalId).toBe(id);
  });
});
