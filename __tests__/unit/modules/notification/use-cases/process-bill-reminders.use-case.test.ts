import { processBillReminders } from '@modules/notification/use-cases/process-bill-reminders.use-case';
import { notificationRepository } from '@modules/notification/repositories/notification.repository';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { spMidnight } from '@core/helpers/dates';

jest.mock('@modules/notification/repositories/notification.repository');
jest.mock('@modules/recurring-transaction/repositories/recurring-transaction.repository');
jest.mock('@modules/transaction/repositories/transaction.repository');

const mockedNotificationRepo = notificationRepository as jest.Mocked<typeof notificationRepository>;
const mockedRecurringRepo = recurringTransactionRepository as jest.Mocked<
  typeof recurringTransactionRepository
>;
const mockedTransactionRepo = transactionRepository as jest.Mocked<typeof transactionRepository>;

const USER = '11111111-1111-1111-1111-111111111111';
const DAY_MS = 24 * 60 * 60 * 1000;

const recurring = (daysAhead: number, overrides: Record<string, unknown> = {}) => ({
  id: 'rec-1',
  userId: USER,
  type: 'expense',
  title: 'Netflix',
  amount: 5590,
  categoryId: 'cat-1',
  frequency: 'monthly',
  nextExecution: new Date(Date.now() + daysAhead * DAY_MS),
  isActive: true,
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockedTransactionRepo.findByRecurringTransactionId.mockResolvedValue([]);
});

describe('processBillReminders', () => {
  it('creates bill_reminder notification for upcoming expense', async () => {
    mockedRecurringRepo.findUpcomingExpenses.mockResolvedValue([recurring(2)] as never);
    mockedNotificationRepo.findByDedupeKey.mockResolvedValue(null);
    mockedNotificationRepo.create.mockResolvedValue({} as never);

    await processBillReminders();

    expect(mockedNotificationRepo.create).toHaveBeenCalledTimes(1);
    const arg = mockedNotificationRepo.create.mock.calls[0]![0];
    expect(arg.type).toBe('bill_reminder');
    expect(arg.severity).toBe('info');
    expect(arg.userId).toBe(USER);
    expect(arg.relatedId).toBe('rec-1');
    expect(arg.dedupeKey).toMatch(/^bill:rec-1:\d{4}-\d{2}-\d{2}$/);
    expect(arg.message).toContain('Netflix');
    expect(arg.message).toContain('R$ 55,90');
  });

  it('idempotent: dedupeKey already exists → no create', async () => {
    mockedRecurringRepo.findUpcomingExpenses.mockResolvedValue([recurring(1)] as never);
    mockedNotificationRepo.findByDedupeKey.mockResolvedValue({ id: 'n1' } as never);

    await processBillReminders();

    expect(mockedNotificationRepo.create).not.toHaveBeenCalled();
  });

  it('no upcoming expenses → nothing happens', async () => {
    mockedRecurringRepo.findUpcomingExpenses.mockResolvedValue([]);

    await processBillReminders();

    expect(mockedNotificationRepo.findByDedupeKey).not.toHaveBeenCalled();
    expect(mockedNotificationRepo.create).not.toHaveBeenCalled();
  });

  it('scheduler race: another run already stored the dedupe key → no error', async () => {
    mockedRecurringRepo.findUpcomingExpenses.mockResolvedValue([recurring(2)] as never);
    mockedNotificationRepo.findByDedupeKey.mockResolvedValue(null);
    mockedNotificationRepo.create.mockResolvedValue(null);

    await expect(processBillReminders()).resolves.toBeUndefined();
  });

  it('a failure on one item does not stop the reminders of the others', async () => {
    mockedRecurringRepo.findUpcomingExpenses.mockResolvedValue([
      recurring(2, { id: 'rec-fail' }),
      recurring(3, { id: 'rec-ok' }),
    ] as never);
    mockedNotificationRepo.findByDedupeKey.mockResolvedValue(null);
    mockedNotificationRepo.create
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValueOnce({} as never);

    await expect(processBillReminders()).resolves.toBeUndefined();

    expect(mockedNotificationRepo.create).toHaveBeenCalledTimes(2);
    expect(mockedNotificationRepo.create.mock.calls[1]![0].relatedId).toBe('rec-ok');
  });

  it('asks for expenses from the real clock, not the shifted wall clock', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-23T12:00:00Z') });
    mockedRecurringRepo.findUpcomingExpenses.mockResolvedValue([]);

    await processBillReminders();

    const [from] = mockedRecurringRepo.findUpcomingExpenses.mock.calls[0]!;
    expect(from).toEqual(new Date('2026-12-23T12:00:00Z'));
    jest.useRealTimers();
  });

  const remindWithPayment = async (now: string, nextExecution: string) => {
    jest.useFakeTimers({ now: new Date(now) });
    mockedRecurringRepo.findUpcomingExpenses.mockResolvedValue([
      recurring(0, { nextExecution: spMidnight(nextExecution), dayOfMonth: 25 }),
    ] as never);
    mockedTransactionRepo.findByRecurringTransactionId.mockResolvedValue([
      { recurringTransactionId: 'rec-1', date: spMidnight('2026-12-22') },
    ] as never);
    mockedNotificationRepo.findByDedupeKey.mockResolvedValue(null);

    await processBillReminders();
    jest.useRealTimers();
  };

  it('does not remind an occurrence that is already paid', async () => {
    await remindWithPayment('2026-12-23T12:00:00Z', '2026-12-25');

    expect(mockedTransactionRepo.findByRecurringTransactionId).toHaveBeenCalledWith('rec-1', USER);
    expect(mockedNotificationRepo.create).not.toHaveBeenCalled();
  });

  it('reminds the occurrence after the paid one', async () => {
    await remindWithPayment('2027-01-23T12:00:00Z', '2027-01-25');

    expect(mockedNotificationRepo.create).toHaveBeenCalledTimes(1);
  });
});
