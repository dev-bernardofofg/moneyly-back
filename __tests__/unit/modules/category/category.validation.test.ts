import { categoryRepository } from '@modules/category/repositories/category.repository';
import { userCategoryPreferencesRepository } from '@modules/category/repositories/user-category-preferences.repository';
import {
  validateCategoryIsNotInUse,
  validateCategoryNameAvailable,
} from '@modules/category/validations/category.validation';

jest.mock('@modules/category/repositories/category.repository');
jest.mock('@modules/category/repositories/user-category-preferences.repository');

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

describe('validateCategoryNameAvailable', () => {
  const userId = 'user-1';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('looks the name up only among categories visible to the user', async () => {
    (categoryRepository.findByNameVisibleToUser as jest.Mock).mockResolvedValue([]);

    await validateCategoryNameAvailable('Pets', userId);

    expect(categoryRepository.findByNameVisibleToUser).toHaveBeenCalledWith('Pets', userId);
  });

  it('passes when no visible category has the name', async () => {
    (categoryRepository.findByNameVisibleToUser as jest.Mock).mockResolvedValue([]);

    await expect(validateCategoryNameAvailable('Pets', userId)).resolves.toBeUndefined();
  });

  it('refuses with 400 when a visible category already has the name', async () => {
    (categoryRepository.findByNameVisibleToUser as jest.Mock).mockResolvedValue([
      { id: 'cat-2', name: 'pets' },
    ]);

    await expect(validateCategoryNameAvailable('Pets', userId)).rejects.toMatchObject({
      status: 400,
    });
  });

  it('ignores the category being renamed', async () => {
    (categoryRepository.findByNameVisibleToUser as jest.Mock).mockResolvedValue([
      { id: 'cat-1', name: 'pets' },
    ]);

    await expect(validateCategoryNameAvailable('Pets', userId, 'cat-1')).resolves.toBeUndefined();
  });

  const hiddenLeisure = { id: 'global-1', name: 'Lazer', isGlobal: true };
  const findMatches = categoryRepository.findByNameVisibleToUser as jest.Mock;
  const findPreference = userCategoryPreferencesRepository.findByUserIdAndCategoryId as jest.Mock;

  it('says the name is taken by a hidden category', async () => {
    findMatches.mockResolvedValue([hiddenLeisure]);
    findPreference.mockResolvedValue({ isVisible: false });

    await expect(validateCategoryNameAvailable('LAZER', userId)).rejects.toMatchObject({
      status: 400,
      message: 'Já existe Lazer nas ocultas.',
    });
    expect(findPreference).toHaveBeenCalledWith(userId, 'global-1');
  });

  it('says the same when renaming an own category to the hidden name', async () => {
    findMatches.mockResolvedValue([{ id: 'cat-1', name: 'lazer', isGlobal: false }, hiddenLeisure]);
    findPreference.mockResolvedValue({ isVisible: false });

    await expect(validateCategoryNameAvailable('Lazer', userId, 'cat-1')).rejects.toMatchObject({
      status: 400,
      message: 'Já existe Lazer nas ocultas.',
    });
  });

  it.each([
    ['no preference', null],
    ['a visible preference', { isVisible: true }],
  ])('keeps the plain message for a visible global with %s', async (_label, preference) => {
    findMatches.mockResolvedValue([hiddenLeisure]);
    findPreference.mockResolvedValue(preference);

    await expect(validateCategoryNameAvailable('Lazer', userId)).rejects.toMatchObject({
      message: 'Categoria já existe',
    });
  });

  it('keeps the plain message when an own category also has the hidden name', async () => {
    findMatches.mockResolvedValue([hiddenLeisure, { id: 'cat-9', name: 'lazer', isGlobal: false }]);
    findPreference.mockResolvedValue({ isVisible: false });

    await expect(validateCategoryNameAvailable('Lazer', userId)).rejects.toMatchObject({
      message: 'Categoria já existe',
    });
  });
});
