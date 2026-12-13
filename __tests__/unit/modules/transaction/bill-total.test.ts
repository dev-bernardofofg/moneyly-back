import { spMidnight } from '@core/helpers/dates';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { financialPeriodService } from '@modules/financial-period';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { billTotal } from '@modules/transaction/use-cases/bill-total.use-case';
import { projectedInstallments } from '@modules/transaction/use-cases/projected-installments.use-case';

jest.mock('@modules/account/repositories/account.repository');
jest.mock('@modules/account/repositories/card-open-bill.repository');
jest.mock('@modules/financial-period');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/transaction/use-cases/projected-installments.use-case');

const due = spMidnight('2027-01-05');
const otherDue = spMidnight('2027-02-05');
const card = { id: 'c', dueDay: 5 };

const mockTransactions = (rows: object[]) =>
  jest
    .mocked(transactionRepository.sumCardBillByAccountAndCategory)
    .mockResolvedValue(rows as never);
const mockOpenBills = (rows: object[]) =>
  jest.mocked(cardOpenBillRepository.findByUserId).mockResolvedValue(rows as never);
const mockProjected = (rows: object[]) =>
  jest.mocked(projectedInstallments).mockResolvedValue(rows as never);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(accountRepository.findByIdAndUserId).mockResolvedValue(card as never);
  jest.mocked(financialPeriodService.findOrCreatePeriodForDate).mockResolvedValue('period');
  mockTransactions([]);
  mockOpenBills([]);
  mockProjected([]);
});

describe('billTotal', () => {
  it('compares a partial payment against the informed amount, not zero', async () => {
    mockOpenBills([{ accountId: 'c', dueDate: due, amount: 80000 }]);

    expect(await billTotal('u', 'c', due)).toBe(80000);
  });

  it('counts projected installments in the total', async () => {
    mockProjected([{ accountId: 'c', due, amount: 20000 }]);

    expect(await billTotal('u', 'c', due)).toBe(20000);
    expect(projectedInstallments).toHaveBeenCalledWith('u', [card]);
  });

  it('sums the purchases without an informed amount', async () => {
    mockTransactions([{ total: 30000 }]);

    expect(await billTotal('u', 'c', due)).toBe(30000);
  });

  it('keeps purchases plus installments when they pass the informed amount', async () => {
    mockTransactions([{ total: 30000 }]);
    mockProjected([{ accountId: 'c', due, amount: 20000 }]);
    mockOpenBills([{ accountId: 'c', dueDate: due, amount: 40000 }]);

    expect(await billTotal('u', 'c', due)).toBe(50000);
  });

  it('ignores informed and projected amounts of another card or due date', async () => {
    mockProjected([{ accountId: 'c', due: otherDue, amount: 20000 }]);
    mockOpenBills([
      { accountId: 'c', dueDate: otherDue, amount: 80000 },
      { accountId: 'other', dueDate: due, amount: 70000 },
    ]);

    expect(await billTotal('u', 'c', due)).toBe(0);
  });
});
