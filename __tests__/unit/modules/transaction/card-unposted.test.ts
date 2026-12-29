import { spMidnight } from '@core/helpers/dates';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import {
  cardUnposted,
  cardUnpostedByPeriod,
} from '@modules/transaction/use-cases/card-unposted.use-case';
import { projectedInstallments } from '@modules/transaction/use-cases/projected-installments.use-case';

jest.mock('@modules/account/repositories/account.repository');
jest.mock('@modules/account/repositories/card-open-bill.repository');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/transaction/use-cases/projected-installments.use-case');

// Dias 5 a 5, cartão fecha 25 e vence 5: a fatura que fecha em 25/12 vence em 05/01.
const december = {
  id: 'dec',
  startDate: spMidnight('2026-12-05'),
  endDate: spMidnight('2027-01-05'),
};
const november = {
  id: 'nov',
  startDate: spMidnight('2026-11-05'),
  endDate: spMidnight('2026-12-05'),
};
const due = spMidnight('2027-01-05');
const novemberDue = spMidnight('2026-12-05');
const card = (id: string) => ({ id, type: 'credit_card', closingDay: 25, dueDay: 5 });
const UNPOSTED = { id: 'card-unposted', name: 'Não detalhado' };

const mockPosted = (rows: object[]) =>
  jest.mocked(transactionRepository.sumCardBillByDue).mockResolvedValue(rows as never);
const mockInformed = (rows: object[]) =>
  jest
    .mocked(cardOpenBillRepository.findByUserId)
    .mockResolvedValue(rows.map((row) => ({ carriedAmount: 0, ...row })) as never);
const mockProjected = (rows: object[]) =>
  jest.mocked(projectedInstallments).mockResolvedValue(rows as never);

beforeEach(() => {
  jest.resetAllMocks();
  jest
    .mocked(accountRepository.findActiveByUserId)
    .mockResolvedValue([card('a'), { id: 'checking', type: 'checking' }] as never);
  mockPosted([]);
  mockInformed([]);
  mockProjected([]);
});

describe('cardUnposted', () => {
  it('turns an informed bill without purchases into one "Não detalhado" row', async () => {
    mockInformed([{ accountId: 'a', dueDate: due, amount: 233637 }]);

    expect(await cardUnposted('u', december)).toEqual([
      { accountId: 'a', type: 'expense', amount: 233637, category: UNPOSTED },
    ]);
  });

  it('keeps only the projected installment when the informed amount is below what is known', async () => {
    mockPosted([{ accountId: 'a', due, total: 100000 }]);
    mockProjected([
      { accountId: 'a', due, amount: 20000, categoryId: 'k', categoryName: 'Compras' },
    ]);
    mockInformed([{ accountId: 'a', dueDate: due, amount: 90000 }]);

    expect(await cardUnposted('u', december)).toEqual([
      { accountId: 'a', type: 'expense', amount: 20000, category: { id: 'k', name: 'Compras' } },
    ]);
  });

  it('never goes negative when the informed amount is below the posted purchases', async () => {
    mockPosted([{ accountId: 'a', due, total: 100000 }]);
    mockInformed([{ accountId: 'a', dueDate: due, amount: 50000 }]);

    expect(await cardUnposted('u', december)).toEqual([]);
  });

  it('splits installments by category and adds the informed excess over purchases and installments', async () => {
    mockPosted([{ accountId: 'a', due, total: 10000 }]);
    mockProjected([
      { accountId: 'a', due, amount: 3000, categoryId: 'k', categoryName: 'Compras' },
      { accountId: 'a', due, amount: 2000, categoryId: 'k', categoryName: 'Compras' },
      { accountId: 'a', due, amount: 1000, categoryId: 's', categoryName: 'Saúde' },
    ]);
    mockInformed([{ accountId: 'a', dueDate: due, amount: 20000 }]);

    const rows = await cardUnposted('u', december);

    expect(rows).toEqual([
      { accountId: 'a', type: 'expense', amount: 5000, category: { id: 'k', name: 'Compras' } },
      { accountId: 'a', type: 'expense', amount: 1000, category: { id: 's', name: 'Saúde' } },
      { accountId: 'a', type: 'expense', amount: 4000, category: UNPOSTED },
    ]);
    // Lançado + sem lançamento = total da fatura.
    expect(10000 + rows.reduce((sum, row) => sum + row.amount, 0)).toBe(20000);
  });

  it('leaves the balance carried from the previous bill out of the spending', async () => {
    mockPosted([{ accountId: 'a', due, total: 50000 }]);
    mockInformed([{ accountId: 'a', dueDate: due, amount: 51000, carriedAmount: 1000 }]);

    expect(await cardUnposted('u', december)).toEqual([]);
  });

  it('keeps what the bill has beyond the purchases and the carried balance', async () => {
    mockPosted([{ accountId: 'a', due, total: 49000 }]);
    mockInformed([{ accountId: 'a', dueDate: due, amount: 51000, carriedAmount: 1000 }]);

    expect(await cardUnposted('u', december)).toEqual([
      { accountId: 'a', type: 'expense', amount: 1000, category: UNPOSTED },
    ]);
  });

  it('only reads the bill that closes in the period', async () => {
    mockInformed([
      { accountId: 'a', dueDate: novemberDue, amount: 70000 },
      { accountId: 'a', dueDate: spMidnight('2027-02-05'), amount: 80000 },
    ]);
    mockProjected([
      { accountId: 'a', due: spMidnight('2027-02-05'), amount: 500, categoryId: 'k' },
    ]);

    expect(await cardUnposted('u', december)).toEqual([]);
  });

  it('skips cards without closing or due day', async () => {
    jest
      .mocked(accountRepository.findActiveByUserId)
      .mockResolvedValue([{ id: 'a', type: 'credit_card', closingDay: null, dueDay: 5 }] as never);
    mockInformed([{ accountId: 'a', dueDate: due, amount: 1000 }]);

    expect(await cardUnposted('u', december)).toEqual([]);
    expect(transactionRepository.sumCardBillByDue).not.toHaveBeenCalled();
  });
});

describe('cardUnpostedByPeriod', () => {
  it('reads everything once and splits it by period', async () => {
    jest
      .mocked(accountRepository.findActiveByUserId)
      .mockResolvedValue([card('a'), card('b')] as never);
    mockInformed([
      { accountId: 'a', dueDate: novemberDue, amount: 70000 },
      { accountId: 'b', dueDate: due, amount: 30000 },
    ]);

    const byPeriod = await cardUnpostedByPeriod('u', [november, december]);

    expect(byPeriod.get('nov')).toEqual([
      { accountId: 'a', type: 'expense', amount: 70000, category: UNPOSTED },
    ]);
    expect(byPeriod.get('dec')).toEqual([
      { accountId: 'b', type: 'expense', amount: 30000, category: UNPOSTED },
    ]);
    expect(transactionRepository.sumCardBillByDue).toHaveBeenCalledTimes(1);
    // Desde o vencimento mais antigo entre as faturas pedidas.
    expect(transactionRepository.sumCardBillByDue).toHaveBeenCalledWith(
      'u',
      ['a', 'b'],
      novemberDue
    );
    expect(projectedInstallments).toHaveBeenCalledTimes(1);
    expect(cardOpenBillRepository.findByUserId).toHaveBeenCalledTimes(1);
  });

  it('adds every bill that closes in a long period', async () => {
    const february = spMidnight('2027-02-05');
    mockInformed([
      { accountId: 'a', dueDate: due, amount: 1000 },
      { accountId: 'a', dueDate: february, amount: 2000 },
    ]);
    const long = { ...december, endDate: spMidnight('2027-02-10') };

    expect(await cardUnposted('u', long)).toEqual([
      { accountId: 'a', type: 'expense', amount: 1000, category: UNPOSTED },
      { accountId: 'a', type: 'expense', amount: 2000, category: UNPOSTED },
    ]);
  });

  it('reads no bill in a short period without a closing', async () => {
    mockInformed([{ accountId: 'a', dueDate: due, amount: 1000 }]);
    const short = { ...december, endDate: spMidnight('2026-12-20') };

    expect(await cardUnposted('u', short)).toEqual([]);
  });

  it('gives a bill shared by overlapping periods to the one the writes use', async () => {
    mockInformed([{ accountId: 'a', dueDate: due, amount: 1000 }]);
    const stale = { ...december, id: 'stale', endDate: spMidnight('2026-12-31'), isActive: false };
    const active = { ...december, isActive: true };

    const byPeriod = await cardUnpostedByPeriod('u', [stale, active]);

    expect(byPeriod.get('stale')).toEqual([]);
    expect(byPeriod.get('dec')).toHaveLength(1);
  });

  it('prefers the open period, then the latest start, among overlapping periods', async () => {
    mockInformed([{ accountId: 'a', dueDate: due, amount: 1000 }]);
    const later = { ...december, id: 'later', startDate: spMidnight('2026-12-10'), isActive: true };
    const open = { ...december, id: 'open', isActive: true, expectedEnd: december.endDate };

    const latest = await cardUnpostedByPeriod('u', [december, later]);
    const withOpen = await cardUnpostedByPeriod('u', [later, open]);

    expect(latest.get('later')).toHaveLength(1);
    expect(withOpen.get('open')).toHaveLength(1);
  });

  it('returns an empty list for every period without bills', async () => {
    jest.mocked(accountRepository.findActiveByUserId).mockResolvedValue([]);

    const byPeriod = await cardUnpostedByPeriod('u', [november, december]);

    expect([...byPeriod.entries()]).toEqual([
      ['nov', []],
      ['dec', []],
    ]);
  });
});
