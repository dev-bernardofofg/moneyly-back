import { categoryRepository } from '@modules/category/repositories/category.repository';
import { validateCategoryIsNotInUse } from '@modules/category/validations/category.validation';

jest.mock('@modules/category/repositories/category.repository');

describe('validateCategoryIsNotInUse', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('passes when nothing references the category', async () => {
    (categoryRepository.countUsage as jest.Mock).mockResolvedValue({
      transactions: 0,
      recurringTransactions: 0,
      budgets: 0,
    });

    await expect(validateCategoryIsNotInUse('cat-1')).resolves.toBeUndefined();
  });

  it.each([
    ['transactions', { transactions: 3, recurringTransactions: 0, budgets: 0 }],
    ['recurring transactions', { transactions: 0, recurringTransactions: 1, budgets: 0 }],
    ['budgets', { transactions: 0, recurringTransactions: 0, budgets: 1 }],
  ])('refuses with 409 when the category has %s', async (_label, usage) => {
    (categoryRepository.countUsage as jest.Mock).mockResolvedValue(usage);

    await expect(validateCategoryIsNotInUse('cat-1')).rejects.toMatchObject({ status: 409 });
  });

  it('names what is blocking the delete in the message', async () => {
    (categoryRepository.countUsage as jest.Mock).mockResolvedValue({
      transactions: 3,
      recurringTransactions: 1,
      budgets: 2,
    });

    await expect(validateCategoryIsNotInUse('cat-1')).rejects.toThrow(
      /3 lançamento\(s\).*1 recorrência\(s\).*2 orçamento\(s\)/
    );
  });
});
