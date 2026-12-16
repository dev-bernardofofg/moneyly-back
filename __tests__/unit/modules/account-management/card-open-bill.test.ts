import { spMidnight } from '@core/helpers/dates';
import { saveOpenBillUseCase } from '@modules/account-management/use-cases/card-open-bill.use-cases';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { validateActiveAccount } from '@modules/account/validations/account.validation';
import { financialPeriodService } from '@modules/financial-period';

jest.mock('@modules/account/repositories/card-open-bill.repository');
jest.mock('@modules/account/validations/account.validation');
jest.mock('@modules/financial-period');

beforeEach(() => {
  jest.useFakeTimers({ now: spMidnight('2026-12-16') });
  jest.resetAllMocks();
  jest
    .mocked(validateActiveAccount)
    .mockResolvedValue({ type: 'credit_card', closingDay: 25, dueDay: 5 } as never);
  jest.mocked(cardOpenBillRepository.upsert).mockImplementation(async (row) => row as never);
});

afterEach(() => jest.useRealTimers());

describe('saveOpenBillUseCase', () => {
  it('ensures the period in which the informed bill closes', async () => {
    const saved = await saveOpenBillUseCase('u', 'card', 1000);

    expect(saved.dueDate).toEqual(spMidnight('2027-01-05'));
    expect(financialPeriodService.findOrCreatePeriodForDate).toHaveBeenCalledWith(
      'u',
      spMidnight('2026-12-25')
    );
  });
});
