import {
  adjustExpectedEndSchema,
  closeFinancialPeriodSchema,
  startFinancialPeriodSchema,
  updateFinancialPeriodSchema,
  updateIncomeAndPeriodSchema,
} from '@modules/user/schemas/user.schema';

describe('closeFinancialPeriodSchema', () => {
  it('accepts calendar days', () => {
    const parsed = closeFinancialPeriodSchema.safeParse({
      lastDay: '2026-12-15',
      expectedEnd: '2027-01-16',
    });

    expect(parsed.success).toBe(true);
  });

  it.each(['2026-02-30', '2026-13-01', '15/12/2026'])('rejects %s with the date message', (day) => {
    const parsed = closeFinancialPeriodSchema.safeParse({
      lastDay: day,
      expectedEnd: '2027-01-16',
    });

    expect(parsed.success).toBe(false);
    expect(parsed.error!.issues.map(({ message }) => message)).toEqual([
      'O último dia deve ser uma data no formato AAAA-MM-DD.',
    ]);
  });
});

describe('adjustExpectedEndSchema', () => {
  it.each(['2026-02-30', '2026-13-01'])('rejects %s with the date message', (day) => {
    const parsed = adjustExpectedEndSchema.safeParse({ expectedEnd: day });

    expect(parsed.success).toBe(false);
    expect(parsed.error!.issues.map(({ message }) => message)).toEqual([
      'A data prevista deve ser uma data no formato AAAA-MM-DD.',
    ]);
  });
});

describe('startFinancialPeriodSchema', () => {
  it('accepts calendar days', () => {
    const parsed = startFinancialPeriodSchema.safeParse({
      startDate: '2026-12-05',
      expectedEnd: '2027-01-05',
    });

    expect(parsed.success).toBe(true);
  });

  it.each(['2026-02-30', '2026-13-01'])('rejects %s with the date message', (day) => {
    const parsed = startFinancialPeriodSchema.safeParse({
      startDate: day,
      expectedEnd: '2027-01-05',
    });

    expect(parsed.success).toBe(false);
    expect(parsed.error!.issues.map(({ message }) => message)).toEqual([
      'O início do período deve ser uma data no formato AAAA-MM-DD.',
    ]);
  });
});

describe.each([
  ['updateFinancialPeriodSchema', updateFinancialPeriodSchema],
  ['updateIncomeAndPeriodSchema', updateIncomeAndPeriodSchema],
])('%s', (_name, schema) => {
  it.each([
    [5, 5],
    [1, 31],
    [15, 14],
    [10, 20],
  ])('accepts the days %i to %i', (financialDayStart, financialDayEnd) => {
    expect(schema.safeParse({ financialDayStart, financialDayEnd }).success).toBe(true);
  });

  it.each([
    [5.5, 10],
    [5, 10.5],
  ])('rejects the non integer days %f and %f', (financialDayStart, financialDayEnd) => {
    expect(schema.safeParse({ financialDayStart, financialDayEnd }).success).toBe(false);
  });

  it.each([
    [0, 10],
    [5, 32],
  ])('rejects the days %i and %i out of range', (financialDayStart, financialDayEnd) => {
    expect(schema.safeParse({ financialDayStart, financialDayEnd }).success).toBe(false);
  });
});
