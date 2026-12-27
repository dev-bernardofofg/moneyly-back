import { NotFoundError } from '@core/errors';
import { spMidnight } from '@core/helpers/dates';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { billPaymentOutflowRepository } from '@modules/account/repositories/bill-payment-outflow.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { financialPeriodService } from '@modules/financial-period';
import { getMoneyFlowUseCase } from '@modules/overview/use-cases/get-money-flow.use-case';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { projectedInstallments } from '@modules/transaction/use-cases/projected-installments.use-case';
import { transferRepository } from '@modules/transfer/repositories/transfer.repository';

jest.mock('@modules/account/repositories/account.repository');
jest.mock('@modules/account/repositories/bill-payment-outflow.repository');
jest.mock('@modules/account/repositories/card-open-bill.repository');
jest.mock('@modules/financial-period');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/transaction/use-cases/projected-installments.use-case');
jest.mock('@modules/transfer/repositories/transfer.repository');

const period = {
  id: 'period',
  startDate: spMidnight('2026-12-05'),
  endDate: spMidnight('2027-01-05'),
};

const account = (id: string, type: string, isActive = true) => ({
  id,
  name: id,
  type,
  isActive,
  closingDay: type === 'credit_card' ? 28 : null,
  dueDay: type === 'credit_card' ? 7 : null,
});

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(financialPeriodService.ensureCurrentPeriodExists).mockResolvedValue(period as never);
  jest.mocked(accountRepository.findAllByUserId).mockResolvedValue([]);
  jest.mocked(transactionRepository.sumFlowByAccountAndCategory).mockResolvedValue([]);
  jest.mocked(transactionRepository.sumCardBillByDue).mockResolvedValue([]);
  jest.mocked(transferRepository.findInRange).mockResolvedValue([]);
  jest.mocked(billPaymentOutflowRepository.findInRange).mockResolvedValue([]);
  jest.mocked(cardOpenBillRepository.findByUserId).mockResolvedValue([]);
  jest.mocked(projectedInstallments).mockResolvedValue([]);
});

describe('getMoneyFlowUseCase', () => {
  it('rejects the period of another user', async () => {
    await expect(getMoneyFlowUseCase('u', 'other')).rejects.toEqual(
      new NotFoundError('Período não encontrado')
    );
    expect(financialPeriodService.getPeriodById).toHaveBeenCalledWith('other', 'u');
  });

  it('reads the current period when none is asked', async () => {
    const result = await getMoneyFlowUseCase('u');

    expect(financialPeriodService.ensureCurrentPeriodExists).toHaveBeenCalledWith('u');
    expect(result.periodId).toBe('period');
    expect(transactionRepository.sumFlowByAccountAndCategory).toHaveBeenCalledWith('u', 'period');
  });

  it('reads transfers and bill payments by the dates of the period', async () => {
    await getMoneyFlowUseCase('u');

    expect(transferRepository.findInRange).toHaveBeenCalledWith(
      'u',
      period.startDate,
      period.endDate
    );
    expect(billPaymentOutflowRepository.findInRange).toHaveBeenCalledWith(
      'u',
      period.startDate,
      period.endDate
    );
  });

  it('does not read the bills when none was paid', async () => {
    await getMoneyFlowUseCase('u');

    expect(transactionRepository.sumCardBillByDue).not.toHaveBeenCalled();
    expect(projectedInstallments).not.toHaveBeenCalled();
    expect(cardOpenBillRepository.findByUserId).not.toHaveBeenCalled();
  });

  it('splits income from expenses', async () => {
    jest.mocked(transactionRepository.sumFlowByAccountAndCategory).mockResolvedValue([
      {
        accountId: 'main',
        type: 'income',
        categoryId: 's',
        categoryName: 'Salário',
        total: 900,
        count: 1,
      },
      {
        accountId: 'main',
        type: 'expense',
        categoryId: 'm',
        categoryName: 'Mercado',
        total: 300,
        count: 2,
      },
    ]);

    const result = await getMoneyFlowUseCase('u');

    expect(result.income).toEqual([
      { accountId: 'main', categoryId: 's', name: 'Salário', amount: 900, count: 1 },
    ]);
    expect(result.expenses).toEqual([
      { accountId: 'main', categoryId: 'm', name: 'Mercado', amount: 300, count: 2 },
    ]);
  });

  it('lists only the accounts with movement, removed ones included, never cards', async () => {
    jest
      .mocked(accountRepository.findAllByUserId)
      .mockResolvedValue([
        account('removed', 'checking', false),
        account('savings', 'savings'),
        account('payer', 'checking'),
        account('idle', 'checking'),
        account('card', 'credit_card'),
        account('spender', 'checking'),
      ] as never);
    jest.mocked(transactionRepository.sumFlowByAccountAndCategory).mockResolvedValue([
      {
        accountId: 'spender',
        type: 'expense',
        categoryId: 'm',
        categoryName: 'Mercado',
        total: 300,
        count: 1,
      },
    ]);
    jest
      .mocked(transferRepository.findInRange)
      .mockResolvedValue([
        { fromAccountId: 'removed', toAccountId: 'savings', amount: 100 },
      ] as never);
    jest
      .mocked(billPaymentOutflowRepository.findInRange)
      .mockResolvedValue([{ accountId: 'payer', amount: 100, date: spMidnight('2026-12-07') }]);

    const result = await getMoneyFlowUseCase('u');

    expect(result.accounts).toEqual([
      { accountId: 'payer', name: 'payer', type: 'checking', isActive: true },
      { accountId: 'removed', name: 'removed', type: 'checking', isActive: false },
      { accountId: 'savings', name: 'savings', type: 'savings', isActive: true },
      { accountId: 'spender', name: 'spender', type: 'checking', isActive: true },
    ]);
  });

  it('identifies the payment of a removed card', async () => {
    const due = spMidnight('2026-12-07');
    jest
      .mocked(accountRepository.findAllByUserId)
      .mockResolvedValue([
        account('main', 'checking'),
        account('old', 'credit_card', false),
        account('new', 'credit_card'),
      ] as never);
    jest
      .mocked(billPaymentOutflowRepository.findInRange)
      .mockResolvedValue([{ accountId: 'main', amount: 500, date: due }]);
    jest
      .mocked(transactionRepository.sumCardBillByDue)
      .mockResolvedValue([{ accountId: 'old', due, total: 500 }]);

    const result = await getMoneyFlowUseCase('u');

    expect(result.billPayments).toEqual([
      { accountId: 'main', amount: 500, date: due, cardId: 'old', cardName: 'old', dueDate: due },
    ]);
    expect(transactionRepository.sumCardBillByDue).toHaveBeenCalledWith(
      'u',
      ['old', 'new'],
      spMidnight('2026-10-05')
    );
  });

  describe('bill of a removed card that only matches with what was not purchased', () => {
    const due = spMidnight('2026-12-07');

    beforeEach(() => {
      jest
        .mocked(accountRepository.findAllByUserId)
        .mockResolvedValue([
          account('main', 'checking'),
          account('old', 'credit_card', false),
          account('new', 'credit_card'),
        ] as never);
      jest
        .mocked(billPaymentOutflowRepository.findInRange)
        .mockResolvedValue([{ accountId: 'main', amount: 500, date: due }]);
      jest
        .mocked(transactionRepository.sumCardBillByDue)
        .mockResolvedValue([{ accountId: 'old', due, total: 300 }]);
    });

    const identified = {
      accountId: 'main',
      amount: 500,
      date: due,
      cardId: 'old',
      cardName: 'old',
      dueDate: due,
    };

    it('matches by the informed amount', async () => {
      jest
        .mocked(cardOpenBillRepository.findByUserId)
        .mockResolvedValue([
          { accountId: 'old', dueDate: due, amount: 500, informedAt: due },
        ] as never);

      const result = await getMoneyFlowUseCase('u');

      expect(result.billPayments).toEqual([identified]);
    });

    it('matches by the purchases plus a predicted installment', async () => {
      jest
        .mocked(projectedInstallments)
        .mockResolvedValue([{ accountId: 'old', due, amount: 200 }] as never);

      const result = await getMoneyFlowUseCase('u');

      expect(result.billPayments).toEqual([identified]);
      expect(projectedInstallments).toHaveBeenCalledWith('u', [
        expect.objectContaining({ id: 'old' }),
        expect.objectContaining({ id: 'new' }),
      ]);
    });
  });

  it('leaves the card empty when the payment cannot be identified', async () => {
    const date = spMidnight('2026-12-07');
    jest
      .mocked(accountRepository.findAllByUserId)
      .mockResolvedValue([
        account('main', 'checking'),
        account('a', 'credit_card'),
        account('b', 'credit_card'),
      ] as never);
    jest
      .mocked(billPaymentOutflowRepository.findInRange)
      .mockResolvedValue([{ accountId: 'main', amount: 500, date }]);

    const result = await getMoneyFlowUseCase('u');

    expect(result.billPayments).toEqual([
      { accountId: 'main', amount: 500, date, cardId: null, cardName: null, dueDate: null },
    ]);
  });
});
