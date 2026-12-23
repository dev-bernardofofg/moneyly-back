import { MAX_AMOUNT_CENTS } from '@core/helpers/amount.constants';
import { createTransferSchema } from '@modules/transfer/schemas/transfer.schema';
import { transactionSchema } from '@modules/transaction/schemas/transaction.schema';
import { createCategoryBudgetSchema } from '@modules/budget/schemas/budget.schema';

const UUID = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
const UUID_B = '4f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';

describe('amount ceiling shared by the schemas', () => {
  it('is R$ 9.999.999,99 in cents', () => {
    expect(MAX_AMOUNT_CENTS).toBe(999999999);
  });

  it.each([
    [
      'transaction',
      (amount: number) =>
        transactionSchema.safeParse({ type: 'expense', title: 'x', amount, category: UUID }),
    ],
    [
      'transfer',
      (amount: number) =>
        createTransferSchema.safeParse({
          fromAccountId: UUID,
          toAccountId: UUID_B,
          amount,
          date: '2026-01-10',
        }),
    ],
    [
      'budget',
      (amount: number) =>
        createCategoryBudgetSchema.safeParse({ categoryId: UUID, monthlyLimit: amount }),
    ],
  ])('%s accepts the ceiling and rejects one cent above it', (_name, parse) => {
    expect(parse(MAX_AMOUNT_CENTS).success).toBe(true);
    expect(parse(MAX_AMOUNT_CENTS + 1).success).toBe(false);
  });
});
