import { createSavingsGoalSchema } from '@modules/goal/schemas/goal.schema';
import { createCategoryBudgetSchema } from '@modules/budget/schemas/budget.schema';
import { transactionSchema } from '@modules/transaction/schemas/transaction.schema';
import { centsInput } from '@core/schemas/cents.schema';

describe('centsInput', () => {
  it.each([
    ['1500', 1500],
    [1500, 1500],
    ['0', 0],
  ])('accepts %p as %p', (input, expected) => {
    expect(centsInput.parse(input)).toBe(expected);
  });

  it.each(['12abc', '1,5', '150,00', '1e3', '', ' 10', '-5', '1.5', 'abc'])(
    'rejects the text %p',
    (input) => {
      expect(centsInput.safeParse(input).success).toBe(false);
    }
  );

  it.each([null, undefined, {}, true])('rejects %p', (input) => {
    expect(centsInput.safeParse(input).success).toBe(false);
  });
});

describe('schemas that take a money field', () => {
  it('rejects a decimal comma in the budget limit', () => {
    const parsed = createCategoryBudgetSchema.safeParse({
      categoryId: '11111111-1111-4111-8111-111111111111',
      monthlyLimit: '150,00',
    });

    expect(parsed.success).toBe(false);
  });

  it('rejects trailing text in the goal target amount', () => {
    const parsed = createSavingsGoalSchema.safeParse({
      title: 'Viagem',
      targetAmount: '12abc',
      targetDate: '2030-01-01',
    });

    expect(parsed.success).toBe(false);
  });

  it('rejects an amount with a decimal comma in the transaction', () => {
    const parsed = transactionSchema.safeParse({
      type: 'expense',
      title: 'Mercado',
      amount: '1,5',
      category: '11111111-1111-4111-8111-111111111111',
      date: '2026-12-01',
    });

    expect(parsed.success).toBe(false);
  });

  it('keeps accepting an amount sent as digits', () => {
    const parsed = createCategoryBudgetSchema.safeParse({
      categoryId: '11111111-1111-4111-8111-111111111111',
      monthlyLimit: '15000',
    });

    expect(parsed.success).toBe(true);
    expect(parsed.data?.monthlyLimit).toBe(15000);
  });
});
