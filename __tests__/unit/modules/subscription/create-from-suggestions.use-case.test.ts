import { spMidnight } from '@core/helpers/dates';
import { resolveAccountId } from '@modules/account/use-cases/account.use-cases';
import { financialPeriodService } from '@modules/financial-period';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { categoryRepository } from '@modules/category/repositories/category.repository';
import { fromSuggestionsSchema } from '@modules/recurring-transaction/schemas/recurring-transaction.schema';
import { createFromSuggestionsUseCase } from '@modules/subscription/use-cases/create-from-suggestions.use-case';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { validateCategoryExistsForUser } from '@modules/transaction/validations/transaction.validation';

jest.mock('@modules/recurring-transaction/repositories/recurring-transaction.repository');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/account/use-cases/account.use-cases');
jest.mock('@modules/category/repositories/category.repository');
jest.mock('@modules/transaction/validations/transaction.validation');
jest.mock('@modules/financial-period', () => ({
  financialPeriodService: { createNextPeriods: jest.fn() },
}));

const mockedRepo = jest.mocked(recurringTransactionRepository);
const mockedTransactions = jest.mocked(transactionRepository);
const mockedAccountId = jest.mocked(resolveAccountId);
const mockedCategory = jest.mocked(validateCategoryExistsForUser);
const mockedPeriods = jest.mocked(financialPeriodService);
const mockedCategories = jest.mocked(categoryRepository);

const USER = '11111111-1111-4111-8111-111111111111';
const CATEGORY = '33333333-3333-4333-8333-333333333333';
const ACCOUNT = '44444444-4444-4444-8444-444444444444';
const TX = { id: 'tx' } as never;

const item = {
  key: 'streaming flix',
  type: 'expense' as const,
  title: 'Streaming Flix',
  amount: 5590,
  categoryId: CATEGORY,
  accountId: ACCOUNT,
  frequency: 'monthly' as const,
  dayOfMonth: 10,
  lastDate: spMidnight('2026-12-10'),
  idempotencyKey: 'batch-1',
};
const gym = {
  ...item,
  key: 'gym club',
  title: 'Gym Club',
  amount: 9900,
  idempotencyKey: 'batch-2',
};

const stored = (data: object, id: string) => ({ id, ...data }) as never;

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers().setSystemTime(new Date('2026-12-28T15:00:00Z'));
  mockedRepo.findByIdempotencyKey.mockResolvedValue(null);
  mockedRepo.findByIdempotencyKeys.mockResolvedValue([]);
  mockedRepo.findByUserId.mockResolvedValue([]);
  mockedRepo.createOnce.mockImplementation(async (data) =>
    stored(data, `rec-${data.idempotencyKey}`)
  );
  mockedTransactions.findUnlinkedExpensesSince.mockResolvedValue([]);
  mockedTransactions.runInTransaction.mockImplementation((work) => work(TX));
  mockedAccountId.mockImplementation(async (_userId, accountId) => accountId || ACCOUNT);
  mockedCategory.mockResolvedValue({} as never);
  mockedCategories.findGlobalCategories.mockResolvedValue([]);
});

afterEach(() => jest.useRealTimers());

describe('createFromSuggestionsUseCase', () => {
  it('creates each item with the last charge day and the statement key, in order', async () => {
    const result = await createFromSuggestionsUseCase(USER, [item, gym]);

    expect(result.map(({ id }) => id)).toEqual(['rec-batch-1', 'rec-batch-2']);
    expect(mockedRepo.createOnce).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        userId: USER,
        title: 'Streaming Flix',
        statementKey: 'streaming flix',
        startDate: spMidnight('2026-12-10'),
        accountId: ACCOUNT,
        idempotencyKey: 'batch-1',
      }),
      TX
    );
    expect(mockedPeriods.createNextPeriods).toHaveBeenCalledTimes(1);
    expect(mockedPeriods.createNextPeriods).toHaveBeenCalledWith(USER, 3);
  });

  it('creates the next periods before the transaction', async () => {
    await createFromSuggestionsUseCase(USER, [item]);

    expect(mockedPeriods.createNextPeriods.mock.invocationCallOrder[0]).toBeLessThan(
      mockedTransactions.runInTransaction.mock.invocationCallOrder[0]!
    );
  });

  it('writes nothing when the next periods cannot be created', async () => {
    mockedPeriods.createNextPeriods.mockRejectedValueOnce(new Error('periods down'));

    await expect(createFromSuggestionsUseCase(USER, [item])).rejects.toThrow('periods down');
    expect(mockedTransactions.runInTransaction).not.toHaveBeenCalled();
    expect(mockedRepo.createOnce).not.toHaveBeenCalled();
  });

  it('returns the stored rows in the order of the items, with one query', async () => {
    // O banco não garante a ordem do IN.
    mockedRepo.findByIdempotencyKeys.mockResolvedValue([
      stored({ idempotencyKey: 'batch-2' }, 'old-batch-2'),
      stored({ idempotencyKey: 'batch-1' }, 'old-batch-1'),
    ]);

    const result = await createFromSuggestionsUseCase(USER, [item, gym]);

    expect(result.map(({ id }) => id)).toEqual(['old-batch-1', 'old-batch-2']);
    expect(mockedRepo.findByIdempotencyKeys).toHaveBeenCalledTimes(1);
    expect(mockedRepo.findByIdempotencyKeys).toHaveBeenCalledWith(USER, ['batch-1', 'batch-2']);
    expect(mockedRepo.findByUserId).not.toHaveBeenCalled();
    expect(mockedRepo.createOnce).not.toHaveBeenCalled();
    expect(mockedPeriods.createNextPeriods).not.toHaveBeenCalled();
  });

  it('answers 409 naming the item already registered when only some keys are known', async () => {
    mockedRepo.findByIdempotencyKeys.mockResolvedValue([
      stored({ idempotencyKey: 'batch-1' }, 'old'),
    ]);
    mockedRepo.findByUserId.mockResolvedValue([
      { statementKey: 'streaming flix', title: 'Renamed' },
    ] as never);

    await expect(createFromSuggestionsUseCase(USER, [item, gym])).rejects.toMatchObject({
      status: 409,
      message: 'Já existe uma recorrente de "Streaming Flix".',
    });
    expect(mockedRepo.findByUserId).toHaveBeenCalledWith(USER, true);
    expect(mockedRepo.createOnce).not.toHaveBeenCalled();
  });

  it('matches a recurrence without statement key by its title', async () => {
    mockedRepo.findByUserId.mockResolvedValue([{ statementKey: null, title: 'GYM CLUB' }] as never);

    await expect(createFromSuggestionsUseCase(USER, [gym])).rejects.toMatchObject({
      status: 409,
    });
  });

  it('rejects two items with the same type and key', async () => {
    const twin = { ...item, title: 'Flix again', idempotencyKey: 'batch-3' };

    await expect(createFromSuggestionsUseCase(USER, [item, twin])).rejects.toMatchObject({
      status: 409,
      message: 'Já existe uma recorrente de "Flix again".',
    });
    expect(mockedRepo.createOnce).not.toHaveBeenCalled();
  });

  it('accepts the same key as income and as expense', async () => {
    const income = { ...item, type: 'income' as const, idempotencyKey: 'batch-3' };

    await expect(createFromSuggestionsUseCase(USER, [item, income])).resolves.toHaveLength(2);
  });

  // O primeiro envio grava entre a leitura das chaves e a das recorrências.
  it('returns the winner instead of 409 when the same batch lands in between', async () => {
    mockedRepo.findByIdempotencyKeys
      .mockResolvedValueOnce([])
      .mockResolvedValue([stored({ idempotencyKey: 'batch-1' }, 'old')]);
    mockedRepo.findByUserId.mockResolvedValue([
      { statementKey: 'streaming flix', title: 'Streaming Flix' },
    ] as never);

    await expect(createFromSuggestionsUseCase(USER, [item])).resolves.toMatchObject([
      { id: 'old' },
    ]);
  });

  it.each([
    ['category', () => mockedCategory.mockRejectedValue(new Error('invalid'))],
    ['account', () => mockedAccountId.mockRejectedValue(new Error('invalid'))],
  ])('writes nothing for an invalid %s', async (_name, breakIt) => {
    breakIt();

    await expect(createFromSuggestionsUseCase(USER, [item])).rejects.toThrow('invalid');
    expect(mockedTransactions.runInTransaction).not.toHaveBeenCalled();
    expect(mockedRepo.createOnce).not.toHaveBeenCalled();
  });

  // Global oculta some da busca do usuário, mas os lançamentos dele já a usam.
  it('accepts a global category the user has hidden', async () => {
    mockedCategories.findGlobalCategories.mockResolvedValue([{ id: CATEGORY }] as never);
    mockedCategory.mockRejectedValue(new Error('Categoria não encontrada'));

    await expect(createFromSuggestionsUseCase(USER, [item])).resolves.toHaveLength(1);
  });

  it('links the unlinked expenses of the last 45 days inside the transaction', async () => {
    mockedTransactions.findUnlinkedExpensesSince.mockResolvedValue([
      {
        id: 'paid',
        title: 'Streaming Flix',
        amount: 5590,
        date: spMidnight('2026-12-09'),
        accountId: ACCOUNT,
      },
    ]);

    await createFromSuggestionsUseCase(USER, [item]);

    expect(mockedTransactions.findUnlinkedExpensesSince).toHaveBeenCalledWith(
      USER,
      spMidnight('2026-11-13')
    );
    expect(mockedTransactions.linkToRecurrence).toHaveBeenCalledWith(
      'paid',
      USER,
      'rec-batch-1',
      TX
    );
  });

  it('uses the row of a concurrent send and links nothing for it', async () => {
    mockedRepo.createOnce.mockResolvedValue(null);
    mockedRepo.findByIdempotencyKey.mockResolvedValue(stored({}, 'winner'));
    mockedTransactions.findUnlinkedExpensesSince.mockResolvedValue([
      {
        id: 'paid',
        title: 'Streaming Flix',
        amount: 5590,
        date: spMidnight('2026-12-10'),
        accountId: ACCOUNT,
      },
    ]);

    await expect(createFromSuggestionsUseCase(USER, [item])).resolves.toMatchObject([
      { id: 'winner' },
    ]);
    expect(mockedTransactions.linkToRecurrence).not.toHaveBeenCalled();
  });
});

describe('fromSuggestionsSchema', () => {
  const body = { ...item, lastDate: '2026-12-10' };
  const parse = (items: unknown[]) => fromSuggestionsSchema.safeParse({ items });

  const distinct = (length: number) =>
    Array.from({ length }, (_, index) => ({ ...body, idempotencyKey: `batch-${index}` }));

  it('reads lastDate as the São Paulo midnight of the day', () => {
    const parsed = parse([{ ...body, lastDate: '2026-12-10T15:00:00.000Z' }]);

    expect(parsed.data?.items[0]?.lastDate).toEqual(spMidnight('2026-12-10'));
  });

  it('accepts from 1 to 50 items', () => {
    expect(parse([]).success).toBe(false);
    expect(parse(distinct(50)).success).toBe(true);
    expect(parse(distinct(51)).success).toBe(false);
  });

  it('asks for a key of its own on each item', () => {
    const parsed = parse([body, { ...body, key: 'gym club', idempotencyKey: ' batch-1 ' }]);

    expect(parsed.error?.issues).toMatchObject([
      { path: ['items'], message: 'Cada item precisa de uma chave de idempotência própria.' },
    ]);
  });

  it.each([
    ['lastDate', 'A data da última cobrança é obrigatória.'],
    ['idempotencyKey', 'A chave de idempotência é obrigatória.'],
  ])('says in Portuguese that %s is missing', (field, message) => {
    const parsed = parse([{ ...body, [field]: undefined }]);

    expect(parsed.error?.issues).toMatchObject([{ message }]);
  });

  it('describes the key of each item in the contract', () => {
    const { element } = fromSuggestionsSchema.shape.items.innerType();

    expect(element.shape.idempotencyKey.description).toContain('uma por item');
  });

  it.each([
    ['idempotencyKey', undefined],
    ['accountId', undefined],
    ['key', '   '],
    ['key', 'a'.repeat(201)],
    ['frequency', 'daily'],
    ['lastDate', '10/12/2026'],
    ['lastDate', '1990-01-01'],
  ])('rejects %s = %s', (field, value) => {
    expect(parse([{ ...body, [field]: value }]).success).toBe(false);
  });
});
