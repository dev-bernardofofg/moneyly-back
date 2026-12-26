import { spMidnight } from '@core/helpers/dates';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { financialPeriodService } from '@modules/financial-period';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';
import { getFinancialInsightsUseCase } from '@modules/overview/use-cases/get-financial-insights.use-case';
import { getPeriodProjectionUseCase } from '@modules/overview/use-cases/get-period-projection.use-case';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { projectedInstallments } from '@modules/transaction/use-cases/projected-installments.use-case';

jest.mock('@modules/account/repositories/account.repository');
jest.mock('@modules/account/repositories/card-bill-payment.repository');
jest.mock('@modules/account/repositories/card-open-bill.repository');
// Só o serviço é mockado: o corte usa os helpers de data reais do módulo.
jest.mock('@modules/financial-period', () => ({
  ...jest.requireActual('@modules/financial-period'),
  financialPeriodService: { ensureCurrentPeriodExists: jest.fn(), getPeriodById: jest.fn() },
}));
jest.mock('@modules/financial-period/repositories/financial-period.repository');
jest.mock('@modules/overview/use-cases/get-period-projection.use-case');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/transaction/use-cases/bill-total.use-case');
jest.mock('@modules/transaction/use-cases/projected-installments.use-case');

const period = (id: string, start: string, end: string, transactionCount: number) => ({
  id,
  startDate: spMidnight(start),
  endDate: spMidnight(end),
  transactionCount,
});
const december = period('dec', '2026-12-05', '2027-01-05', 2);
const november = period('nov', '2026-11-05', '2026-12-05', 2);
// Cartão com extrato mais novo: só a conta corrente define o último dia coberto.
const accounts = [
  { id: 'chk', type: 'checking', dataThrough: new Date('2026-12-09T15:00:00.000Z') },
  {
    id: 'a',
    type: 'credit_card',
    dataThrough: spMidnight('2026-12-20'),
    closingDay: 25,
    dueDay: 5,
  },
];

const storedPeriods = (...periods: ReturnType<typeof period>[]) =>
  jest
    .mocked(financialPeriodRepository.findAllByUserWithTransactionCount)
    .mockResolvedValue(periods as never);

beforeEach(() => {
  jest.useFakeTimers({ now: spMidnight('2026-12-25') });
  jest.resetAllMocks();
  jest.mocked(accountRepository.findActiveByUserId).mockResolvedValue(accounts as never);
  jest.mocked(cardOpenBillRepository.findByUserId).mockResolvedValue([]);
  jest.mocked(projectedInstallments).mockResolvedValue([]);
  jest
    .mocked(financialPeriodService.ensureCurrentPeriodExists)
    .mockResolvedValue(december as never);
  jest
    .mocked(getPeriodProjectionUseCase)
    .mockResolvedValue({ projected: { recurringExpense: 0 } } as never);
  jest.mocked(transactionRepository.sumCardBillByDue).mockResolvedValue([]);
  jest.mocked(transactionRepository.sumByPeriodAndCategory).mockResolvedValue([]);
  jest
    .mocked(transactionRepository.sumFlowsInPeriodBefore)
    .mockImplementation(async (_userId, periodId) => {
      if (periodId === 'dec') return [{ type: 'expense', accountType: 'checking', total: 98000 }];
      return [{ type: 'expense', accountType: 'checking', total: 144000 }];
    });
});

afterEach(() => jest.useRealTimers());

describe('same point of the previous period in the insights', () => {
  it('cuts both periods at the last day covered by the checking statement', async () => {
    storedPeriods(december, november);

    const insights = await getFinancialInsightsUseCase('u');

    expect(transactionRepository.sumFlowsInPeriodBefore).toHaveBeenCalledWith(
      'u',
      'dec',
      spMidnight('2026-12-10')
    );
    expect(transactionRepository.sumFlowsInPeriodBefore).toHaveBeenCalledWith(
      'u',
      'nov',
      spMidnight('2026-11-10')
    );
    expect(insights.spending.samePoint).toEqual({
      through: '2026-12-09T03:00:00.000Z',
      incomeDeltaPct: null,
      expenseDeltaPct: -31.9,
    });
  });

  it('takes the period right before, even without movement', async () => {
    const empty = period('nov', '2026-11-05', '2026-12-05', 0);
    storedPeriods(december, empty, period('oct', '2026-10-05', '2026-11-05', 5));

    await getFinancialInsightsUseCase('u');

    expect(transactionRepository.sumFlowsInPeriodBefore).toHaveBeenCalledWith(
      'u',
      'nov',
      spMidnight('2026-11-10')
    );
  });

  it('is null without a previous period, without reading the sums', async () => {
    storedPeriods(december);

    const insights = await getFinancialInsightsUseCase('u');

    expect(insights.spending.samePoint).toBeNull();
    expect(transactionRepository.sumFlowsInPeriodBefore).not.toHaveBeenCalled();
  });
});
