import { spMidnight } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { billTotal, settleableBillTotal } from '@modules/transaction/use-cases/bill-total.use-case';
import { projectedInstallments } from '@modules/transaction/use-cases/projected-installments.use-case';

jest.mock('@modules/account/repositories/card-open-bill.repository');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/transaction/use-cases/projected-installments.use-case');

const due = spMidnight('2027-01-05');
const otherDue = spMidnight('2027-02-05');
const card = { id: 'c', dueDay: 5 } as Account;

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
  mockTransactions([]);
  mockOpenBills([]);
  mockProjected([]);
});

describe('billTotal', () => {
  it('compares a partial payment against the informed amount, not zero', async () => {
    mockOpenBills([{ accountId: 'c', dueDate: due, amount: 80000 }]);

    expect(await billTotal('u', card, due)).toBe(80000);
  });

  it('counts projected installments in the total', async () => {
    mockProjected([{ accountId: 'c', due, amount: 20000 }]);

    expect(await billTotal('u', card, due)).toBe(20000);
    expect(projectedInstallments).toHaveBeenCalledWith('u', [card]);
  });

  it('reads the purchases of the bill by its due date', async () => {
    await billTotal('u', card, due);

    expect(transactionRepository.sumCardBillByAccountAndCategory).toHaveBeenCalledWith('u', due, [
      'c',
    ]);
  });

  it('sums the purchases without an informed amount', async () => {
    mockTransactions([{ total: 30000 }]);

    expect(await billTotal('u', card, due)).toBe(30000);
  });

  it('keeps purchases plus installments when they pass the informed amount', async () => {
    mockTransactions([{ total: 30000 }]);
    mockProjected([{ accountId: 'c', due, amount: 20000 }]);
    mockOpenBills([{ accountId: 'c', dueDate: due, amount: 40000 }]);

    expect(await billTotal('u', card, due)).toBe(50000);
  });

  it('ignores informed and projected amounts of another card or due date', async () => {
    mockProjected([{ accountId: 'c', due: otherDue, amount: 20000 }]);
    mockOpenBills([
      { accountId: 'c', dueDate: otherDue, amount: 80000 },
      { accountId: 'other', dueDate: due, amount: 70000 },
    ]);

    expect(await billTotal('u', card, due)).toBe(0);
  });
});

describe('settleableBillTotal', () => {
  it('has no total when only projected installments are known', async () => {
    mockProjected([{ accountId: 'c', due, amount: 20000 }]);

    expect(await settleableBillTotal('u', card, due)).toBeNull();
  });

  it('has a total when the purchases come from imported lines', async () => {
    mockTransactions([{ total: 30000 }]);
    mockProjected([{ accountId: 'c', due, amount: 20000 }]);

    expect(await settleableBillTotal('u', card, due)).toBe(50000);
  });

  it('has a total when the amount is informed, even below the projected installments', async () => {
    mockProjected([{ accountId: 'c', due, amount: 20000 }]);
    mockOpenBills([{ accountId: 'c', dueDate: due, amount: 10000 }]);

    expect(await settleableBillTotal('u', card, due)).toBe(20000);
  });

  it('keeps an empty bill at zero', async () => {
    expect(await settleableBillTotal('u', card, due)).toBe(0);
  });

  it('uses the installments it receives instead of computing them again', async () => {
    mockTransactions([{ total: 1000 }]);
    mockProjected([{ accountId: 'c', due, amount: 99999 }]);

    const total = await settleableBillTotal('u', card, due, [
      { accountId: 'c', due, amount: 20000 },
      { accountId: 'other', due, amount: 5000 },
    ] as never);

    expect(total).toBe(21000);
    expect(projectedInstallments).not.toHaveBeenCalled();
  });
});
