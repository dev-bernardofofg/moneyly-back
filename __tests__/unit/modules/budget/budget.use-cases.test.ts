/**
 * Testes unitários para budget.service (reescrito contra a API atual).
 */
import { createBudgetUseCase } from '@modules/budget/use-cases/create-budget.use-case';
import { deleteBudgetUseCase } from '@modules/budget/use-cases/delete-budget.use-case';
import { getBudgetProgressByCategoryUseCase } from '@modules/budget/use-cases/get-budget-progress-by-category.use-case';
import { getBudgetProgressUseCase } from '@modules/budget/use-cases/get-budget-progress.use-case';
import { getBudgetStatus } from '@modules/budget/helpers/budget-status';
import { listBudgetsUseCase } from '@modules/budget/use-cases/list-budgets.use-case';
import { updateBudgetUseCase } from '@modules/budget/use-cases/update-budget.use-case';
import { budgetRepository } from '@modules/budget/repositories/budget.repository';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { financialPeriodService } from '@modules/financial-period';
import { validateBudgetExists } from '@modules/budget/validations/budget.validation';
import { cardUnposted } from '@modules/transaction/use-cases/card-unposted.use-case';
import { findCardIds } from '@modules/account';
import { validateCategoryExistsForUser } from '@modules/transaction/validations/transaction.validation';
import { HttpError } from '@core/errors/http-error';

jest.mock('@modules/account', () => ({ findCardIds: jest.fn() }));
jest.mock('@modules/budget/repositories/budget.repository');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/budget/validations/budget.validation');
jest.mock('@modules/transaction/validations/transaction.validation');
jest.mock('@modules/transaction/use-cases/card-unposted.use-case');
jest.mock('@modules/financial-period', () => ({
  ensurePeriodExists: jest.fn((_req: unknown, _res: unknown, next: () => void) => next()),
  financialPeriodService: {
    ensureCurrentPeriodExists: jest.fn().mockResolvedValue({ id: 'p1' }),
    getPeriodById: jest.fn().mockResolvedValue({ id: 'p1' }),
  },
}));
jest.mock('@modules/user/validations/user.validation', () => ({
  requireUser: jest.fn().mockResolvedValue({ id: 'user-123' }),
}));

const budgetRepo = budgetRepository as jest.Mocked<typeof budgetRepository>;
const txRepo = transactionRepository as jest.Mocked<typeof transactionRepository>;
const periodSvc = financialPeriodService as jest.Mocked<typeof financialPeriodService>;
const mockedValidateBudgetExists = validateBudgetExists as jest.Mock;
const mockedUnposted = jest.mocked(cardUnposted);

const USER = 'user-123';

const budgetWithCat = (over: Record<string, unknown> = {}) => ({
  id: 'budget-1',
  monthlyLimit: 1000,
  category: { id: 'cat-1', name: 'Alimentação' },
  ...over,
});

const expense = (amount: string, catId = 'cat-1') => ({
  id: 'tx',
  type: 'expense',
  accountId: 'checking',
  amount,
  category: { id: catId, name: 'x' },
});

// Entrada no cartão é estorno e abate o gasto; entrada em conta corrente não.
const income = (amount: string, accountId: string, catId = 'cat-1') => ({
  ...expense(amount, catId),
  type: 'income',
  accountId,
});

beforeEach(() => {
  jest.clearAllMocks();
  periodSvc.ensureCurrentPeriodExists.mockResolvedValue({ id: 'p1' } as never);
  periodSvc.getPeriodById.mockResolvedValue({ id: 'p1' } as never);
  mockedUnposted.mockResolvedValue([]);
  jest.mocked(findCardIds).mockResolvedValue(new Set(['card']));
});

describe('card refunds in budgets', () => {
  const rows = [expense('500'), income('200', 'card'), income('900', 'checking')];

  it('listBudgetsUseCase nets the card refund from the spent', async () => {
    budgetRepo.getBudgetWithCategory.mockResolvedValue([budgetWithCat()] as never);
    txRepo.findByPeriodId.mockResolvedValue(rows as never);

    const r = await listBudgetsUseCase(USER);

    expect(findCardIds).toHaveBeenCalledWith(USER);
    expect(r[0]).toMatchObject({ spent: 300, remaining: 700, percentage: 30 });
  });

  it('getBudgetProgressUseCase nets the card refund from the spent', async () => {
    budgetRepo.getBudgetWithCategory.mockResolvedValue([budgetWithCat()] as never);
    txRepo.findByPeriodId.mockResolvedValue(rows as never);

    const r = await getBudgetProgressUseCase(USER);

    expect(r[0]).toMatchObject({ spent: 300, remaining: 700, percentage: 30 });
  });

  it('getBudgetProgressByCategoryUseCase nets the card refund from the spent', async () => {
    budgetRepo.findByUserIdAndCategoryId.mockResolvedValue({ monthlyLimit: 1000 } as never);
    txRepo.findByPeriodId.mockResolvedValue(rows as never);

    const r = await getBudgetProgressByCategoryUseCase(USER, 'cat-1');

    expect(r.percentage).toBeCloseTo(30);
  });

  it('a refund larger than the category spending leaves it at zero', async () => {
    budgetRepo.getBudgetWithCategory.mockResolvedValue([budgetWithCat()] as never);
    txRepo.findByPeriodId.mockResolvedValue([expense('100'), income('300', 'card')] as never);

    const r = await listBudgetsUseCase(USER);

    expect(r[0]).toMatchObject({ spent: 0, remaining: 1000, percentage: 0 });
  });
});

// Parcela prevista da fatura que fecha no período, ainda sem compra lançada.
const unpostedRow = (amount: number, catId = 'cat-1') => ({
  accountId: 'card',
  type: 'expense' as const,
  amount,
  category: { id: catId, name: 'x' },
});

describe('createBudgetUseCase', () => {
  it('creates budget (limit becomes string)', async () => {
    budgetRepo.findByUserIdAndCategoryId.mockResolvedValue(null);
    budgetRepo.create.mockResolvedValue({ id: 'b1' } as never);

    const r = await createBudgetUseCase(USER, {
      categoryId: 'cat-1',
      monthlyLimit: 1500.5,
    });

    expect(budgetRepo.create).toHaveBeenCalledWith({
      userId: USER,
      categoryId: 'cat-1',
      monthlyLimit: 1500.5,
    });
    expect(r).toEqual({ id: 'b1' });
  });

  it('checks that the category belongs to the user before creating', async () => {
    budgetRepo.findByUserIdAndCategoryId.mockResolvedValue(null);
    budgetRepo.create.mockResolvedValue({ id: 'b1' } as never);

    await createBudgetUseCase(USER, { categoryId: 'cat-1', monthlyLimit: 100 });

    expect(validateCategoryExistsForUser).toHaveBeenCalledWith('cat-1', USER);
  });

  it('does not create a budget for a category the user cannot use', async () => {
    jest
      .mocked(validateCategoryExistsForUser)
      .mockRejectedValueOnce(new HttpError(404, 'Categoria não encontrada'));

    await expect(
      createBudgetUseCase(USER, { categoryId: 'foreign-cat', monthlyLimit: 100 })
    ).rejects.toMatchObject({ status: 404 });

    expect(budgetRepo.create).not.toHaveBeenCalled();
  });

  it('rejects duplicate (409)', async () => {
    budgetRepo.findByUserIdAndCategoryId.mockResolvedValue({ id: 'x' } as never);
    await expect(
      createBudgetUseCase(USER, { categoryId: 'cat-1', monthlyLimit: 100 })
    ).rejects.toThrow(HttpError);
    expect(budgetRepo.create).not.toHaveBeenCalled();
  });
});

describe('listBudgetsUseCase', () => {
  it('computes spent/remaining/percentage/status for current period', async () => {
    budgetRepo.getBudgetWithCategory.mockResolvedValue([budgetWithCat()] as never);
    txRepo.findByPeriodId.mockResolvedValue([expense('250'), expense('150')] as never);

    const r = await listBudgetsUseCase(USER);

    expect(periodSvc.ensureCurrentPeriodExists).toHaveBeenCalledWith(USER);
    expect(r[0]).toMatchObject({
      spent: 400,
      remaining: 600,
      percentage: 40,
      status: 'safe',
    });
  });

  it('counts the unposted part of the card bill in its category', async () => {
    budgetRepo.getBudgetWithCategory.mockResolvedValue([budgetWithCat()] as never);
    txRepo.findByPeriodId.mockResolvedValue([expense('250')] as never);
    mockedUnposted.mockResolvedValue([unpostedRow(200), unpostedRow(900, 'card-unposted')]);

    const r = await listBudgetsUseCase(USER);

    expect(mockedUnposted).toHaveBeenCalledWith(USER, { id: 'p1' });
    expect(r[0]).toMatchObject({ spent: 450, remaining: 550 });
  });

  it('uses getPeriodById when periodId provided', async () => {
    budgetRepo.getBudgetWithCategory.mockResolvedValue([] as never);
    txRepo.findByPeriodId.mockResolvedValue([] as never);

    await listBudgetsUseCase(USER, 'period-9');

    expect(periodSvc.getPeriodById).toHaveBeenCalledWith('period-9', USER);
  });

  it('nonexistent period → 404', async () => {
    budgetRepo.getBudgetWithCategory.mockResolvedValue([] as never);
    periodSvc.ensureCurrentPeriodExists.mockResolvedValue(null as never);

    await expect(listBudgetsUseCase(USER)).rejects.toThrow(HttpError);
  });
});

describe('updateBudgetUseCase', () => {
  it('validates existence and updates with string limit', async () => {
    mockedValidateBudgetExists.mockResolvedValue(undefined);
    budgetRepo.update.mockResolvedValue({ id: 'b1' } as never);

    const r = await updateBudgetUseCase(USER, 'b1', { monthlyLimit: 2000 });

    expect(mockedValidateBudgetExists).toHaveBeenCalledWith('b1', USER);
    expect(budgetRepo.update).toHaveBeenCalledWith('b1', {
      monthlyLimit: 2000,
    });
    expect(r).toEqual({ id: 'b1' });
  });

  it('propagates validation error', async () => {
    mockedValidateBudgetExists.mockRejectedValue(new HttpError(404, 'Orçamento não encontrado'));
    await expect(updateBudgetUseCase(USER, 'b1', { monthlyLimit: 1 })).rejects.toThrow(HttpError);
    expect(budgetRepo.update).not.toHaveBeenCalled();
  });
});

describe('deleteBudgetUseCase', () => {
  it('validates existence and deletes', async () => {
    mockedValidateBudgetExists.mockResolvedValue(undefined);
    budgetRepo.delete.mockResolvedValue(true as never);

    const r = await deleteBudgetUseCase(USER, 'b1');

    expect(mockedValidateBudgetExists).toHaveBeenCalledWith('b1', USER);
    expect(budgetRepo.delete).toHaveBeenCalledWith('b1');
    expect(r).toBe(true);
  });
});

describe('getBudgetStatus', () => {
  it('thresholds safe/attention/warning/exceeded', () => {
    expect(getBudgetStatus(0)).toBe('safe');
    expect(getBudgetStatus(74.99)).toBe('safe');
    expect(getBudgetStatus(75)).toBe('attention');
    expect(getBudgetStatus(89.99)).toBe('attention');
    expect(getBudgetStatus(90)).toBe('warning');
    expect(getBudgetStatus(99.99)).toBe('warning');
    expect(getBudgetStatus(100)).toBe('exceeded');
    expect(getBudgetStatus(150)).toBe('exceeded');
  });
});

describe('getBudgetProgressUseCase', () => {
  it('percentage capped at 100 and remaining non-negative', async () => {
    budgetRepo.getBudgetWithCategory.mockResolvedValue([budgetWithCat()] as never);
    txRepo.findByPeriodId.mockResolvedValue([expense('1200')] as never);

    const r = await getBudgetProgressUseCase(USER);

    expect(r[0]).toMatchObject({
      spent: 1200,
      remaining: 0,
      percentage: 100,
      status: 'exceeded',
    });
  });
});

describe('getBudgetProgressUseCase with the card bill', () => {
  it('counts the unposted part of the card bill in its category', async () => {
    budgetRepo.getBudgetWithCategory.mockResolvedValue([budgetWithCat()] as never);
    txRepo.findByPeriodId.mockResolvedValue([expense('100')] as never);
    mockedUnposted.mockResolvedValue([unpostedRow(300)]);

    const r = await getBudgetProgressUseCase(USER);

    expect(r[0]).toMatchObject({ spent: 400, remaining: 600 });
  });
});

describe('getBudgetProgressByCategory', () => {
  it('no budget → safe 0%', async () => {
    budgetRepo.findByUserIdAndCategoryId.mockResolvedValue(null);

    const r = await getBudgetProgressByCategoryUseCase(USER, 'cat-1');

    expect(r).toEqual({ percentage: 0, status: 'safe' });
  });

  it('reads only the budget of the requesting user', async () => {
    budgetRepo.findByUserIdAndCategoryId.mockResolvedValue(null);

    await getBudgetProgressByCategoryUseCase(USER, 'cat-1');

    expect(budgetRepo.findByUserIdAndCategoryId).toHaveBeenCalledWith(USER, 'cat-1');
    expect(budgetRepo.findByCategoryId).not.toHaveBeenCalled();
  });

  it('with budget computes percentage/status', async () => {
    budgetRepo.findByUserIdAndCategoryId.mockResolvedValue({
      monthlyLimit: 1000,
    } as never);
    txRepo.findByPeriodId.mockResolvedValue([expense('950')] as never);

    const r = await getBudgetProgressByCategoryUseCase(USER, 'cat-1');

    expect(r.percentage).toBeCloseTo(95);
    expect(r.status).toBe('warning');
  });

  it('counts the unposted part of the card bill in its category', async () => {
    budgetRepo.findByUserIdAndCategoryId.mockResolvedValue({ monthlyLimit: 1000 } as never);
    txRepo.findByPeriodId.mockResolvedValue([expense('500')] as never);
    mockedUnposted.mockResolvedValue([unpostedRow(250), unpostedRow(900, 'other')]);

    const r = await getBudgetProgressByCategoryUseCase(USER, 'cat-1');

    expect(r.percentage).toBeCloseTo(75);
  });
});

describe('budget status near a threshold', () => {
  beforeEach(() => {
    budgetRepo.getBudgetWithCategory.mockResolvedValue([
      budgetWithCat({ monthlyLimit: 100000 }),
    ] as never);
    txRepo.findByPeriodId.mockResolvedValue([expense('99950')] as never);
  });

  it('listBudgetsUseCase does not flag exceeded for 99.95% spent', async () => {
    const r = await listBudgetsUseCase(USER);

    expect(r[0]).toMatchObject({ percentage: 100, status: 'warning' });
  });

  it('listBudgetsUseCase and getBudgetProgressUseCase agree on the status', async () => {
    const [listed] = await listBudgetsUseCase(USER);
    const [progress] = await getBudgetProgressUseCase(USER);

    expect(listed?.status).toBe(progress?.status);
  });

  it('listBudgetsUseCase keeps attention at 89.6% spent', async () => {
    txRepo.findByPeriodId.mockResolvedValue([expense('89600')] as never);

    const r = await listBudgetsUseCase(USER);

    expect(r[0]).toMatchObject({ percentage: 90, status: 'attention' });
  });
});
