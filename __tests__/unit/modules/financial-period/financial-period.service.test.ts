import { spDayString, spMidnight } from '@core/helpers/dates';
import type { FinancialPeriod } from '@infra/db/schema.types';
import { financialPeriodService } from '@modules/financial-period/financial-period.service';
import type { RebucketRow } from '@modules/financial-period/financial-period.types';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';

interface MockNotification {
  id: string;
  periodId: string | null;
}

// Banco em memória: a trava enfileira as requisições e um erro desfaz o que a transação gravou.
const mockDb = {
  periods: [] as FinancialPeriod[],
  rows: [] as RebucketRow[],
  notifications: [] as MockNotification[],
  days: { financialDayStart: 5 as number | null, financialDayEnd: 5 as number | null },
  lock: Promise.resolve() as Promise<unknown>,
  nextId: 0,
};

jest.mock('@modules/financial-period/repositories/financial-period.repository', () => {
  const byStart = (a: FinancialPeriod, b: FinancialPeriod) =>
    a.startDate.getTime() - b.startDate.getTime();
  const replace = (id: string, changes: Partial<FinancialPeriod>) => {
    mockDb.periods = mockDb.periods.map((p) => (p.id === id ? { ...p, ...changes } : p));
  };
  return {
    financialPeriodRepository: {
      findOpen: jest.fn(async () =>
        mockDb.periods
          .filter((p) => p.expectedEnd)
          .sort(byStart)
          .pop()
      ),
      findTimeline: jest.fn(async () => [...mockDb.periods].sort(byStart)),
      withTimelineLock: jest.fn((_userId: string, work: (tx: unknown) => Promise<unknown>) => {
        const run = mockDb.lock.then(async () => {
          const snapshot = JSON.stringify(mockDb.periods);
          try {
            return await work({});
          } catch (error) {
            mockDb.periods = JSON.parse(snapshot, (key, value) =>
              ['startDate', 'endDate', 'expectedEnd'].includes(key) && value
                ? new Date(value)
                : value
            );
            throw error;
          }
        });
        mockDb.lock = run.catch(() => undefined);
        return run;
      }),
      insertPeriods: jest.fn(async (_tx, userId: string, ranges: FinancialPeriod[]) => {
        const created = ranges.map(({ startDate, endDate }) => ({
          id: `new-${mockDb.nextId++}`,
          userId,
          startDate,
          endDate,
          expectedEnd: null,
          previousExpectedEnd: null,
          isActive: true,
          createdAt: startDate,
          updatedAt: startDate,
        }));
        mockDb.periods.push(...created);
        return created;
      }),
      setRange: jest.fn(async (_tx, _userId, { id, startDate, endDate }) =>
        replace(id, { startDate, endDate })
      ),
      markOpen: jest.fn(async (_tx, _userId, id: string, expectedEnd: Date) =>
        replace(id, { expectedEnd, isActive: true })
      ),
      findRebucketRows: jest.fn(async (_tx, _userId, ids: string[]) =>
        mockDb.rows.filter((row) => ids.includes(row.periodId!))
      ),
      setTransactionsPeriod: jest.fn(async (_tx, _userId, ids: string[], periodId: string) => {
        mockDb.rows = mockDb.rows.map((row) => (ids.includes(row.id) ? { ...row, periodId } : row));
      }),
      moveNotifications: jest.fn(async (_tx, _userId, fromIds: string[], toId: string) => {
        for (const n of mockDb.notifications) if (fromIds.includes(n.periodId!)) n.periodId = toId;
      }),
      deleteEmptyPeriods: jest.fn(async (_tx, _userId, ids: string[]) => {
        const empty = ids.filter(
          (id) =>
            !mockDb.rows.some((row) => row.periodId === id) &&
            !mockDb.notifications.some((n) => n.periodId === id)
        );
        mockDb.periods = mockDb.periods.filter((p) => !empty.includes(p.id));
        return empty.length;
      }),
      findAllByUserWithTransactionCount: jest.fn(async () =>
        [...mockDb.periods]
          .sort(byStart)
          .reverse()
          .map((p) => ({ ...p, transactionCount: 0 }))
      ),
      findUserPeriodDays: jest.fn(async () => mockDb.days),
    },
  };
});

const USER = 'user-1';

const period = (id: string, start: string, end: string, expectedEnd?: string): FinancialPeriod => ({
  id,
  userId: USER,
  startDate: spMidnight(start),
  endDate: spMidnight(end),
  expectedEnd: expectedEnd ? spMidnight(expectedEnd) : null,
  previousExpectedEnd: null,
  isActive: true,
  createdAt: spMidnight(start),
  updatedAt: spMidnight(start),
});

const row = (id: string, periodId: string, date: string): RebucketRow => ({
  id,
  periodId,
  date: spMidnight(date),
  billDueDate: null,
  accountType: 'checking',
  closingDay: null,
  dueDay: null,
  recurrenceType: null,
  recurrenceFrequency: null,
  dayOfMonth: null,
  nextExecution: null,
});

const ranges = () =>
  [...mockDb.periods]
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
    .map((p) => [p.id, spDayString(p.startDate), spDayString(p.endDate)]);

const today = (day: string) => {
  jest.useFakeTimers({ now: new Date(`${day}T12:00:00-03:00`) });
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
  mockDb.periods = [];
  mockDb.rows = [];
  mockDb.notifications = [];
  mockDb.days = { financialDayStart: 5, financialDayEnd: 5 };
  mockDb.nextId = 0;
});

afterAll(() => jest.useRealTimers());

describe('ensureCurrentPeriodExists', () => {
  it('returns the open period without taking the lock while the expected end is ahead', async () => {
    today('2026-12-16');
    mockDb.periods = [period('dec', '2026-12-05', '2027-01-05', '2027-01-05')];

    const open = await financialPeriodService.ensureCurrentPeriodExists(USER);

    expect(open.id).toBe('dec');
    expect(financialPeriodRepository.withTimelineLock).not.toHaveBeenCalled();
  });

  it('opens the stored period containing today on first use, keeping 5 to 5 ends', async () => {
    today('2026-12-16');
    mockDb.periods = [
      period('nov', '2026-11-05', '2026-12-05'),
      period('dec', '2026-12-05', '2027-01-05'),
      period('jan', '2027-01-05', '2027-02-05'),
    ];

    const open = await financialPeriodService.ensureCurrentPeriodExists(USER);

    expect(open.id).toBe('dec');
    expect(spDayString(open.expectedEnd!)).toBe('2027-01-05');
    expect(financialPeriodRepository.setRange).not.toHaveBeenCalled();
    expect(ranges()).toEqual([
      ['nov', '2026-11-05', '2026-12-05'],
      ['dec', '2026-12-05', '2027-01-05'],
      ['jan', '2027-01-05', '2027-02-05'],
    ]);
  });

  it('makes inclusive ends exclusive on first use for 1 to 31', async () => {
    today('2026-12-16');
    mockDb.days = { financialDayStart: 1, financialDayEnd: 31 };
    mockDb.periods = [
      period('nov', '2026-11-01', '2026-11-30'),
      period('dec', '2026-12-01', '2026-12-31'),
    ];

    const open = await financialPeriodService.ensureCurrentPeriodExists(USER);

    expect(open.id).toBe('dec');
    expect(spDayString(open.expectedEnd!)).toBe('2027-01-01');
    expect(ranges()).toEqual([
      ['nov', '2026-11-01', '2026-12-01'],
      ['dec', '2026-12-01', '2027-01-01'],
    ]);
  });

  it('does not stretch an end over the start of another stored period on first use', async () => {
    today('2026-12-16');
    mockDb.days = { financialDayStart: 1, financialDayEnd: 31 };
    mockDb.periods = [
      period('nov', '2026-11-01', '2026-11-30'),
      { ...period('other', '2026-11-30', '2026-12-30'), isActive: false },
      period('dec', '2026-12-01', '2026-12-31'),
    ];

    await financialPeriodService.ensureCurrentPeriodExists(USER);

    expect(ranges()).toEqual([
      ['nov', '2026-11-01', '2026-11-30'],
      ['other', '2026-11-30', '2026-12-30'],
      ['dec', '2026-12-01', '2027-01-01'],
    ]);
  });

  it('creates the first period from the profile days when there is none', async () => {
    today('2026-12-16');
    mockDb.days = { financialDayStart: null, financialDayEnd: null };

    const open = await financialPeriodService.ensureCurrentPeriodExists(USER);

    expect([spDayString(open.startDate), spDayString(open.endDate)]).toEqual([
      '2026-12-01',
      '2027-01-01',
    ]);
    expect(spDayString(open.expectedEnd!)).toBe('2027-01-01');
  });

  describe('with the expected end passed', () => {
    beforeEach(() => {
      mockDb.periods = [
        period('dec', '2026-12-05', '2027-01-05', '2027-01-05'),
        period('jan', '2027-01-05', '2027-02-05'),
        period('feb', '2027-02-05', '2027-03-05'),
      ];
      mockDb.rows = [
        row('turn-day', 'jan', '2027-01-05'),
        row('tomorrow', 'jan', '2027-01-06'),
        row('later', 'jan', '2027-01-20'),
      ];
    });

    it('extends the open period to tomorrow and brings the rows that now fit', async () => {
      today('2027-01-05');

      const open = await financialPeriodService.ensureCurrentPeriodExists(USER);

      expect(spDayString(open.endDate)).toBe('2027-01-06');
      expect(spDayString(open.expectedEnd!)).toBe('2027-01-05');
      expect(ranges()).toEqual([
        ['dec', '2026-12-05', '2027-01-06'],
        ['jan', '2027-01-06', '2027-02-05'],
        ['feb', '2027-02-05', '2027-03-05'],
      ]);
      expect(mockDb.rows.map(({ id, periodId }) => [id, periodId])).toEqual([
        ['turn-day', 'dec'],
        ['tomorrow', 'jan'],
        ['later', 'jan'],
      ]);
    });

    it('moves once when run twice the same day', async () => {
      today('2027-01-05');

      await financialPeriodService.ensureCurrentPeriodExists(USER);
      await financialPeriodService.ensureCurrentPeriodExists(USER);

      expect(financialPeriodRepository.setTransactionsPeriod).toHaveBeenCalledTimes(1);
      expect(financialPeriodRepository.setTransactionsPeriod).toHaveBeenCalledWith(
        expect.anything(),
        USER,
        ['turn-day'],
        'dec'
      );
    });

    it('extends once under two concurrent first requests of the day', async () => {
      today('2027-01-05');

      const [a, b] = await Promise.all([
        financialPeriodService.ensureCurrentPeriodExists(USER),
        financialPeriodService.ensureCurrentPeriodExists(USER),
      ]);

      expect(a.endDate).toEqual(b.endDate);
      expect(financialPeriodRepository.setTransactionsPeriod).toHaveBeenCalledTimes(1);
      expect(ranges()[1]).toEqual(['jan', '2027-01-06', '2027-02-05']);
    });

    it('absorbs a whole future period, moving its notifications before deleting it', async () => {
      today('2027-02-10');
      mockDb.notifications = [{ id: 'alert', periodId: 'jan' }];

      const open = await financialPeriodService.ensureCurrentPeriodExists(USER);

      expect(spDayString(open.endDate)).toBe('2027-02-11');
      expect(ranges()).toEqual([
        ['dec', '2026-12-05', '2027-02-11'],
        ['feb', '2027-02-11', '2027-03-05'],
      ]);
      expect(mockDb.rows.every(({ periodId }) => periodId === 'dec')).toBe(true);
      expect(mockDb.notifications).toEqual([{ id: 'alert', periodId: 'dec' }]);
    });
  });
});

describe('findOrCreatePeriodRowForDate', () => {
  it('counts the turn day once, in the period that starts on it', async () => {
    today('2026-12-16');
    mockDb.periods = [
      period('dec', '2026-12-05', '2027-01-05', '2027-01-05'),
      period('jan', '2027-01-05', '2027-02-05'),
    ];

    const turn = await financialPeriodService.findOrCreatePeriodRowForDate(
      USER,
      spMidnight('2027-01-05')
    );
    const lastDay = await financialPeriodService.findOrCreatePeriodRowForDate(
      USER,
      spMidnight('2027-01-04')
    );

    expect([turn.id, lastDay.id]).toEqual(['jan', 'dec']);
  });

  it('fills a hole in the timeline', async () => {
    today('2026-12-16');
    mockDb.periods = [
      period('sep', '2026-09-05', '2026-10-05'),
      period('dec', '2026-12-05', '2027-01-05', '2027-01-05'),
    ];

    const found = await financialPeriodService.findOrCreatePeriodRowForDate(
      USER,
      spMidnight('2026-11-10')
    );

    expect([spDayString(found.startDate), spDayString(found.endDate)]).toEqual([
      '2026-11-05',
      '2026-12-05',
    ]);
    expect(ranges().map(([, start, end]) => [start, end])).toEqual([
      ['2026-09-05', '2026-10-05'],
      ['2026-10-05', '2026-11-05'],
      ['2026-11-05', '2026-12-05'],
      ['2026-12-05', '2027-01-05'],
    ]);
  });

  it('creates future periods on the expected end day after an extension', async () => {
    today('2027-01-07');
    mockDb.periods = [period('dec', '2026-12-05', '2027-01-05', '2027-01-05')];

    const found = await financialPeriodService.findOrCreatePeriodRowForDate(
      USER,
      spMidnight('2027-02-10')
    );

    expect([spDayString(found.startDate), spDayString(found.endDate)]).toEqual([
      '2027-02-05',
      '2027-03-05',
    ]);
    expect(ranges().map(([, start, end]) => [start, end])).toEqual([
      ['2026-12-05', '2027-01-08'],
      ['2027-01-08', '2027-02-05'],
      ['2027-02-05', '2027-03-05'],
    ]);
  });

  it('puts a date of today in the open period once it was extended', async () => {
    today('2027-01-07');
    mockDb.periods = [
      period('dec', '2026-12-05', '2027-01-05', '2027-01-05'),
      period('jan', '2027-01-05', '2027-02-05'),
    ];

    const found = await financialPeriodService.findOrCreatePeriodRowForDate(
      USER,
      spMidnight('2027-01-07')
    );

    expect(found.id).toBe('dec');
  });
});

describe('createNextPeriods', () => {
  it('returns the open period and the following ones', async () => {
    today('2026-12-16');
    mockDb.periods = [period('dec', '2026-12-05', '2027-01-05', '2027-01-05')];

    const periods = await financialPeriodService.createNextPeriods(USER, 3);

    expect(periods.map((p) => [spDayString(p.startDate), spDayString(p.endDate)])).toEqual([
      ['2026-12-05', '2027-01-05'],
      ['2027-01-05', '2027-02-05'],
      ['2027-02-05', '2027-03-05'],
    ]);
  });
});

describe('getUserPeriods', () => {
  it('marks only the open period as current', async () => {
    today('2026-12-16');
    mockDb.periods = [
      period('dec', '2026-12-05', '2027-01-05', '2027-01-05'),
      period('jan', '2027-01-05', '2027-02-05'),
    ];

    const periods = await financialPeriodService.getUserPeriods(USER);

    expect(periods.map(({ id, isCurrent }) => [id, isCurrent])).toEqual([
      ['jan', false],
      ['dec', true],
    ]);
  });
});
