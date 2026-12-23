import { buildCsv, neutralizeFormula } from '@core/helpers/csv';

describe('neutralizeFormula', () => {
  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\tvalue', '\rvalue'])(
    'prefixes a quote when the cell starts with a formula trigger (%j)',
    (value) => {
      expect(neutralizeFormula(value)).toBe(`'${value}`);
    }
  );

  it('keeps text that does not start with a trigger', () => {
    expect(neutralizeFormula('Mercado = 10')).toBe('Mercado = 10');
  });

  it('keeps an empty cell empty', () => {
    expect(neutralizeFormula('')).toBe('');
  });
});

describe('buildCsv', () => {
  it('quotes every cell, doubles inner quotes and joins with semicolons and CRLF', () => {
    const csv = buildCsv([
      ['a', 'b"c'],
      ['1', '2'],
    ]);

    expect(csv).toBe('"a";"b""c"\r\n"1";"2"');
  });

  it('does not alter numeric cells that start with a minus sign', () => {
    expect(buildCsv([['-12,50']])).toBe('"-12,50"');
  });
});
