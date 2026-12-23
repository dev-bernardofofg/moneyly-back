import { spMidnight } from '@core/helpers/dates';
import { suggestSalaryRows } from '@modules/transaction/helpers/salary-suggestion';

const day = (value: string) => spMidnight(value);
const salary = { amount: 600000, dayOfMonth: 6, nextExecution: day('2027-01-06') };
const row = (externalId: string, amount: number, date: string, type = 'income' as const) => ({
  externalId,
  type,
  amount,
  date: day(date),
});
const occurrence = day('2026-12-06');

describe('suggestSalaryRows', () => {
  it('suggests the largest income near the occurrence and lists the others', () => {
    const rows = [row('pix', 944000, '2026-12-04'), row('extra', 61727, '2026-12-04')];

    expect([...suggestSalaryRows(rows, salary, [])]).toEqual([
      ['pix', { occurrenceDate: occurrence, suggested: true }],
      ['extra', { occurrenceDate: occurrence, suggested: false }],
    ]);
  });

  it('does not suggest an income below half of the salary', () => {
    const result = suggestSalaryRows([row('small', 100000, '2026-12-04')], salary, []);

    expect(result.get('small')).toEqual({ occurrenceDate: occurrence, suggested: false });
  });

  it('does not suggest again for an occurrence that already has its salary', () => {
    const result = suggestSalaryRows([row('pix', 944000, '2026-12-04')], salary, [occurrence]);

    expect(result.get('pix')).toEqual({ occurrenceDate: occurrence, suggested: false });
  });

  it('leaves out expenses and incomes far from any occurrence', () => {
    const rows = [
      { ...row('rent', 944000, '2026-12-04'), type: 'expense' as const },
      row('refund', 944000, '2026-12-20'),
    ];

    expect(suggestSalaryRows(rows, salary, []).size).toBe(0);
  });

  it('suggests one income for each occurrence in the file', () => {
    const rows = [row('nov', 735000, '2026-11-04'), row('dec', 944000, '2026-12-04')];
    const result = suggestSalaryRows(rows, salary, []);

    expect(result.get('nov')).toEqual({ occurrenceDate: day('2026-11-06'), suggested: true });
    expect(result.get('dec')).toEqual({ occurrenceDate: occurrence, suggested: true });
  });

  it('lists a row that cannot be suggested without taking the suggestion from another', () => {
    const transfer = { ...row('transfer', 990000, '2026-12-04'), canSuggest: false };
    const result = suggestSalaryRows([transfer, row('pix', 944000, '2026-12-04')], salary, []);

    expect(result.get('transfer')).toEqual({ occurrenceDate: occurrence, suggested: false });
    expect(result.get('pix')).toEqual({ occurrenceDate: occurrence, suggested: true });
  });

  it('suggests nothing without a salary recurrence', () => {
    expect(suggestSalaryRows([row('pix', 944000, '2026-12-04')], null, []).size).toBe(0);
  });
});
