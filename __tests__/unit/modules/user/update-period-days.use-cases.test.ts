import { NotFoundError } from '@core/errors';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';
import { userRepository } from '@modules/user/repositories/user.repository';
import { updateFinancialPeriodUseCase } from '@modules/user/use-cases/update-financial-period.use-case';
import { updateIncomeAndPeriodUseCase } from '@modules/user/use-cases/update-income-and-period.use-case';

jest.mock('@modules/financial-period/repositories/financial-period.repository');
jest.mock('@modules/user/repositories/user.repository');

const mockedUsers = userRepository as jest.Mocked<typeof userRepository>;

const USER_ID = '11111111-1111-1111-1111-111111111111';
const USER = { id: USER_ID, financialDayStart: 5, financialDayEnd: 4, firstAccess: false };

const touchedPeriodRepository = () =>
  Object.values(financialPeriodRepository).some(
    (method) => jest.isMockFunction(method) && method.mock.calls.length > 0
  );

describe.each([
  ['updateFinancialPeriodUseCase', updateFinancialPeriodUseCase, 'updateFinancialPeriod'],
  ['updateIncomeAndPeriodUseCase', updateIncomeAndPeriodUseCase, 'updateIncomeAndPeriod'],
] as const)('%s', (_name, useCase, repositoryMethod) => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('saves the day settings and returns the user without touching stored periods', async () => {
    mockedUsers[repositoryMethod].mockResolvedValue(USER as never);

    const result = await useCase(USER_ID, 5, 4);

    expect(mockedUsers[repositoryMethod]).toHaveBeenCalledWith(USER_ID, 5, 4);
    expect(result).toBe(USER);
    expect(touchedPeriodRepository()).toBe(false);
  });

  it('throws NotFoundError when the user does not exist', async () => {
    mockedUsers[repositoryMethod].mockResolvedValue(null);

    await expect(useCase(USER_ID, 5, 4)).rejects.toThrow(NotFoundError);
    expect(touchedPeriodRepository()).toBe(false);
  });
});
