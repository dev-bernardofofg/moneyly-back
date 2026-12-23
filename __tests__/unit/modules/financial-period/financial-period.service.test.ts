import { spDayString, spMidnight } from '@core/helpers/dates';
import type { FinancialPeriod } from '@infra/db/schema.types';
import { financialPeriodService } from '@modules/financial-period/financial-period.service';
import type { RebucketRow } from '@modules/financial-period/financial-period.types';
import { referenceDateOf } from '@modules/financial-period/helpers/rebucket';
import { containing } from '@modules/financial-period/helpers/timeline';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';
import { startFinancialPeriodUseCase } from '@modules/user/use-cases/start-financial-period.use-case';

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
  firstAccess: true as boolean | null,
};

jest.mock('@modules/financial-period/repositories/financial-period.repository', () => {
  const DATE_KEYS = ['startDate', 'endDate', 'expectedEnd', 'previousExpectedEnd', 'date'];
  const byStart = (a: FinancialPeriod, b: FinancialPeriod) =>
    a.startDate.getTime() - b.startDate.getTime();
  const replace = (id: string, changes: Partial<FinancialPeriod>) => {
    mockDb.periods = mockDb.periods.map((p) => (p.id === id ? { ...p, ...changes } : p));
  };
  // Mesma restrição única do banco: (usuário, início, fim).
  const assertFree = (id: string | null, startDate: Date, endDate: Date) => {
    const taken = mockDb.periods.some(
      (p) =>
        p.id !== id &&
        p.startDate.getTime() === startDate.getTime() &&
        p.endDate.getTime() === endDate.getTime()
    );
    if (taken) throw new Error('financial_periods_user_start_end_unique');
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
          const { periods, rows, notifications, firstAccess } = mockDb;
          const snapshot = JSON.stringify({ periods, rows, notifications, firstAccess });
          try {
            return await work({});
          } catch (error) {
            const restored = JSON.parse(snapshot, (key, value) =>
              DATE_KEYS.includes(key) && value ? new Date(value) : value
            );
            mockDb.periods = restored.periods;
            mockDb.rows = restored.rows;
            mockDb.notifications = restored.notifications;
            mockDb.firstAccess = restored.firstAccess;
            throw error;
          }
        });
        mockDb.lock = run.catch(() => undefined);
        return run;
      }),
      insertPeriods: jest.fn(async (_tx, userId: string, ranges: FinancialPeriod[]) => {
        for (const { startDate, endDate } of ranges) assertFree(null, startDate, endDate);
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
      setRange: jest.fn(async (_tx, _userId, { id, startDate, endDate }) => {
        assertFree(id, startDate, endDate);
        replace(id, { startDate, endDate });
      }),
      markOpen: jest.fn(async (_tx, _userId, id: string, expectedEnd: Date) =>
        replace(id, { expectedEnd, isActive: true })
      ),
      setOpenState: jest.fn(
        async (_tx, _userId, id: string, { expectedEnd, previousExpectedEnd }: FinancialPeriod) =>
          replace(id, { expectedEnd, previousExpectedEnd })
      ),
      findRebucketRows: jest.fn(
        async (_tx, _userId, scope: { periodIds?: string[]; rowIds?: string[] }) =>
          mockDb.rows.filter(
            (row) =>
              (scope.periodIds && scope.periodIds.includes(row.periodId!)) ||
              (scope.rowIds && scope.rowIds.includes(row.id))
          )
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

jest.mock('@modules/user/repositories/user.repository', () => ({
  userRepository: {
    // Mesmo compare-and-set do banco: só encerra quem ainda está no primeiro acesso.
    finishFirstAccess: jest.fn(async () => {
      if (mockDb.firstAccess !== true) return false;
      mockDb.firstAccess = false;
      return true;
    }),
  },
}));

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

// Cartão que fecha dia 25 e vence dia 5: a fatura que vence em `due` fechou no dia 25 anterior.
const cardRow = (id: string, periodId: string, date: string, due: string): RebucketRow => ({
  ...row(id, periodId, date),
  billDueDate: spMidnight(due),
  accountType: 'credit_card',
  closingDay: 25,
  dueDay: 5,
});

// Salário do dia 20 que caiu antes: conta pela ocorrência que paga.
const salaryRow = (id: string, periodId: string, date: string): RebucketRow => ({
  ...row(id, periodId, date),
  recurrenceType: 'income',
  recurrenceFrequency: 'monthly',
  dayOfMonth: 20,
  nextExecution: spMidnight('2027-01-20'),
});

describe('findPeriodRangeForDate', () => {
  const stored = () => [
    period('sep', '2026-09-05', '2026-10-05'),
    period('dec', '2026-12-05', '2027-01-05', '2027-01-05'),
  ];

  it('returns the stored period that contains the date', async () => {
    today('2026-12-16');
    mockDb.periods = stored();

    const found = await financialPeriodService.findPeriodRangeForDate(
      USER,
      spMidnight('2026-09-20')
    );

    expect([spDayString(found.startDate), spDayString(found.endDate)]).toEqual([
      '2026-09-05',
      '2026-10-05',
    ]);
  });

  it('computes the missing period of a hole without writing it', async () => {
    today('2026-12-16');
    mockDb.periods = stored();

    const found = await financialPeriodService.findPeriodRangeForDate(
      USER,
      spMidnight('2026-11-10')
    );

    expect([spDayString(found.startDate), spDayString(found.endDate)]).toEqual([
      '2026-11-05',
      '2026-12-05',
    ]);
    expect(ranges()).toHaveLength(2);
  });

  it('computes a date far in the past and one in the future without writing periods', async () => {
    today('2026-12-16');
    mockDb.periods = stored();

    const past = await financialPeriodService.findPeriodRangeForDate(
      USER,
      spMidnight('2025-03-10')
    );
    const future = await financialPeriodService.findPeriodRangeForDate(
      USER,
      spMidnight('2027-03-10')
    );

    expect(spDayString(past.startDate)).toBe('2025-03-05');
    expect(spDayString(future.startDate)).toBe('2027-03-05');
    expect(ranges()).toHaveLength(2);
    expect(financialPeriodRepository.insertPeriods).not.toHaveBeenCalled();
  });

  it('gives the same range findOrCreatePeriodRowForDate would create', async () => {
    today('2026-12-16');
    mockDb.periods = stored();
    const date = spMidnight('2025-03-10');

    const peeked = await financialPeriodService.findPeriodRangeForDate(USER, date);
    const created = await financialPeriodService.findOrCreatePeriodRowForDate(USER, date);

    expect([peeked.startDate, peeked.endDate]).toEqual([created.startDate, created.endDate]);
  });
});

const placement = () => Object.fromEntries(mockDb.rows.map(({ id, periodId }) => [id, periodId]));

const stateOf = (id: string) => {
  const found = mockDb.periods.find((p) => p.id === id)!;
  let expectedEnd: string | null = null;
  if (found.expectedEnd) expectedEnd = spDayString(found.expectedEnd);
  let previousExpectedEnd: string | null = null;
  if (found.previousExpectedEnd) previousExpectedEnd = spDayString(found.previousExpectedEnd);
  return { expectedEnd, previousExpectedEnd };
};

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
  mockDb.firstAccess = true;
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

  it('tells which period is open, its expected end and whether it passed', async () => {
    today('2027-01-07');
    mockDb.periods = [
      period('nov', '2026-11-05', '2026-12-05'),
      period('dec', '2026-12-05', '2027-01-08', '2027-01-05'),
    ];

    const periods = await financialPeriodService.getUserPeriods(USER);

    expect(
      periods.map(({ id, isOpen, expectedEnd, isOverdue }) => [
        id,
        isOpen,
        expectedEnd && spDayString(expectedEnd),
        isOverdue,
      ])
    ).toEqual([
      ['dec', true, '2027-01-05', true],
      ['nov', false, null, false],
    ]);
  });

  it('is not overdue on the last expected day', async () => {
    today('2027-01-04');
    mockDb.periods = [period('dec', '2026-12-05', '2027-01-05', '2027-01-05')];

    const [open] = await financialPeriodService.getUserPeriods(USER);

    expect(open!.isOverdue).toBe(false);
  });
});

describe('closePeriod', () => {
  beforeEach(() => {
    today('2026-12-16');
    mockDb.periods = [
      period('nov', '2026-11-05', '2026-12-05'),
      period('dec', '2026-12-05', '2027-01-05', '2027-01-05'),
      period('jan', '2027-01-05', '2027-02-05'),
      period('feb', '2027-02-05', '2027-03-05'),
    ];
    mockDb.rows = [
      row('groceries', 'dec', '2026-12-15'),
      row('pharmacy', 'dec', '2026-12-16'),
      cardRow('late-bill', 'dec', '2026-12-12', '2027-01-05'),
      salaryRow('salary', 'dec', '2026-12-14'),
      cardRow('installment', 'jan', '2026-12-10', '2027-02-05'),
      row('rent', 'feb', '2027-02-10'),
      row('trip', 'feb', '2027-03-01'),
    ];
  });

  const close = (lastDay: string, expectedEnd: string) =>
    financialPeriodService.closePeriod(USER, {
      lastDay: spMidnight(lastDay),
      expectedEnd: spMidnight(expectedEnd),
    });

  it('ends the period on the last day and opens the next with the expected end', async () => {
    const { closed, open } = await close('2026-12-15', '2027-01-16');

    expect([closed.id, spDayString(closed.endDate), closed.isOpen]).toEqual([
      'dec',
      '2026-12-16',
      false,
    ]);
    expect([
      spDayString(open.startDate),
      spDayString(open.endDate),
      spDayString(open.expectedEnd!),
    ]).toEqual(['2026-12-16', '2027-01-16', '2027-01-16']);
    expect(stateOf('dec')).toEqual({ expectedEnd: null, previousExpectedEnd: '2027-01-05' });
  });

  it('turns the following period into the open one and projects the futures from the new end', async () => {
    const { open } = await close('2026-12-15', '2027-01-16');

    expect(open.id).toBe('jan');
    expect(ranges()).toEqual([
      ['nov', '2026-11-05', '2026-12-05'],
      ['dec', '2026-12-05', '2026-12-16'],
      ['jan', '2026-12-16', '2027-01-16'],
      ['feb', '2027-01-16', '2027-02-16'],
      ['new-0', '2027-02-16', '2027-03-16'],
    ]);
  });

  it('moves accounts by date, cards by the bill closing and the salary by its occurrence', async () => {
    await close('2026-12-15', '2027-01-16');

    expect(placement()).toEqual({
      groceries: 'dec',
      pharmacy: 'jan',
      'late-bill': 'jan',
      salary: 'jan',
      installment: 'feb',
      rent: 'feb',
      trip: 'new-0',
    });
  });

  it('keeps today in the closed period when the last day is today', async () => {
    const { open } = await close('2026-12-16', '2027-01-16');
    const todayPeriod = await financialPeriodService.findOrCreatePeriodRowForDate(
      USER,
      spMidnight('2026-12-16')
    );

    expect(spDayString(open.startDate)).toBe('2026-12-17');
    expect(todayPeriod.id).toBe('dec');
    expect(placement().pharmacy).toBe('dec');
  });

  it('opens a new period when the expected end comes before the following one', async () => {
    const { open } = await close('2026-12-15', '2026-12-25');

    expect(open.id).toBe('new-0');
    expect(ranges()).toEqual([
      ['nov', '2026-11-05', '2026-12-05'],
      ['dec', '2026-12-05', '2026-12-16'],
      ['new-0', '2026-12-16', '2026-12-25'],
      ['jan', '2026-12-25', '2027-01-25'],
      ['feb', '2027-01-25', '2027-02-25'],
      ['new-1', '2027-02-25', '2027-03-25'],
    ]);
  });

  it('extends the new period to tomorrow when its expected end already passed', async () => {
    const { open } = await close('2026-12-10', '2026-12-14');

    expect([spDayString(open.endDate), open.isOverdue]).toEqual(['2026-12-17', true]);
  });

  it('refuses a last day after today', async () => {
    await expect(close('2026-12-17', '2027-01-17')).rejects.toThrow(
      'O último dia não pode ser depois de hoje'
    );
  });

  it('refuses a last day before the start of the period', async () => {
    await expect(close('2026-12-04', '2027-01-16')).rejects.toThrow(
      'O último dia não pode ser antes do início do período'
    );
  });

  it('refuses an expected end that is not after the new start', async () => {
    await expect(close('2026-12-15', '2026-12-16')).rejects.toThrow(
      'A data prevista deve ser depois do início do novo período'
    );
  });

  it('writes nothing when a step fails', async () => {
    const before = JSON.stringify({ periods: mockDb.periods, rows: mockDb.rows });
    jest
      .mocked(financialPeriodRepository.setTransactionsPeriod)
      .mockRejectedValueOnce(new Error('connection lost'));

    await expect(close('2026-12-15', '2027-01-16')).rejects.toThrow('connection lost');

    expect(JSON.stringify({ periods: mockDb.periods, rows: mockDb.rows })).toBe(before);
  });

  it('keeps a future left empty, with the notification pointing to it', async () => {
    mockDb.rows = mockDb.rows.filter((r) => r.periodId !== 'feb');
    mockDb.notifications = [{ id: 'budget-alert', periodId: 'feb' }];

    await close('2026-12-15', '2027-03-20');

    expect(mockDb.periods.some((p) => p.id === 'feb')).toBe(true);
    expect(mockDb.notifications).toEqual([{ id: 'budget-alert', periodId: 'feb' }]);
  });

  it('shifts futures a whole month without colliding with their own old ranges', async () => {
    mockDb.periods.push(period('mar', '2027-03-05', '2027-04-05'));

    await close('2026-12-15', '2027-03-05');

    expect(ranges()).toEqual([
      ['nov', '2026-11-05', '2026-12-05'],
      ['dec', '2026-12-05', '2026-12-16'],
      ['jan', '2026-12-16', '2027-03-05'],
      ['feb', '2027-03-05', '2027-04-05'],
      ['mar', '2027-04-05', '2027-05-05'],
    ]);
  });

  it('closes an overdue period at the day the salary came', async () => {
    today('2027-01-10');
    mockDb.rows = [row('late-groceries', 'dec', '2027-01-09')];

    const { open } = await close('2027-01-07', '2027-02-08');

    expect(open.id).toBe('jan');
    expect(ranges()).toEqual([
      ['nov', '2026-11-05', '2026-12-05'],
      ['dec', '2026-12-05', '2027-01-08'],
      ['jan', '2027-01-08', '2027-02-08'],
      ['feb', '2027-02-08', '2027-03-08'],
    ]);
    expect(placement()).toEqual({ 'late-groceries': 'jan' });
  });
});

describe('adjustExpectedEnd', () => {
  beforeEach(() => {
    today('2026-12-16');
    mockDb.periods = [
      period('dec', '2026-12-05', '2027-01-05', '2027-01-05'),
      period('jan', '2027-01-05', '2027-02-05'),
      period('feb', '2027-02-05', '2027-03-05'),
    ];
    mockDb.rows = [row('rent', 'jan', '2027-01-10'), row('trip', 'feb', '2027-02-10')];
  });

  it('moves the end of the open period and the futures after it', async () => {
    const open = await financialPeriodService.adjustExpectedEnd(USER, spMidnight('2027-02-05'));

    expect([open.id, spDayString(open.endDate), spDayString(open.expectedEnd!)]).toEqual([
      'dec',
      '2027-02-05',
      '2027-02-05',
    ]);
    expect(ranges()).toEqual([
      ['dec', '2026-12-05', '2027-02-05'],
      ['jan', '2027-02-05', '2027-03-05'],
      ['feb', '2027-03-05', '2027-04-05'],
    ]);
    expect(placement()).toEqual({ rent: 'dec', trip: 'jan' });
  });

  it('sends rows after an earlier expected end to the futures', async () => {
    mockDb.rows = [row('dinner', 'dec', '2026-12-28')];

    await financialPeriodService.adjustExpectedEnd(USER, spMidnight('2026-12-25'));

    expect(ranges()[0]).toEqual(['dec', '2026-12-05', '2026-12-25']);
    expect(placement()).toEqual({ dinner: 'jan' });
  });

  it('refuses an expected end that is not after the start', async () => {
    await expect(
      financialPeriodService.adjustExpectedEnd(USER, spMidnight('2026-12-05'))
    ).rejects.toThrow('A data prevista deve ser depois do início do período');
  });
});

describe('reopenPeriod', () => {
  const timeline = () => [
    period('nov', '2026-11-05', '2026-12-05'),
    period('dec', '2026-12-05', '2027-01-05', '2027-01-05'),
    period('jan', '2027-01-05', '2027-02-05'),
    period('feb', '2027-02-05', '2027-03-05'),
  ];

  beforeEach(() => {
    today('2026-12-16');
    mockDb.periods = timeline();
    mockDb.rows = [
      row('pharmacy', 'dec', '2026-12-16'),
      cardRow('late-bill', 'dec', '2026-12-12', '2027-01-05'),
      salaryRow('salary', 'dec', '2026-12-14'),
      cardRow('installment', 'jan', '2026-12-10', '2027-02-05'),
      row('trip', 'feb', '2027-03-01'),
    ];
  });

  it('gives back the same periods and expected end the close changed', async () => {
    const before = placement();
    await financialPeriodService.closePeriod(USER, {
      lastDay: spMidnight('2026-12-15'),
      expectedEnd: spMidnight('2027-01-16'),
    });

    const open = await financialPeriodService.reopenPeriod(USER);

    expect([open.id, spDayString(open.endDate), spDayString(open.expectedEnd!)]).toEqual([
      'dec',
      '2027-01-05',
      '2027-01-05',
    ]);
    expect(placement()).toEqual(before);
    expect(ranges().slice(0, 4)).toEqual(
      timeline().map((p) => [p.id, spDayString(p.startDate), spDayString(p.endDate)])
    );
    expect(stateOf('dec')).toEqual({ expectedEnd: '2027-01-05', previousExpectedEnd: null });
    expect(stateOf('jan')).toEqual({ expectedEnd: null, previousExpectedEnd: null });
  });

  it('brings back to the reopened period what was added after the close', async () => {
    await financialPeriodService.closePeriod(USER, {
      lastDay: spMidnight('2026-12-15'),
      expectedEnd: spMidnight('2027-01-16'),
    });
    mockDb.rows.push(row('after-close', 'jan', '2026-12-20'));

    await financialPeriodService.reopenPeriod(USER);

    expect(placement()['after-close']).toBe('dec');
  });

  it('deletes the period the close created, moving its notifications', async () => {
    const before = placement();
    await financialPeriodService.closePeriod(USER, {
      lastDay: spMidnight('2026-12-15'),
      expectedEnd: spMidnight('2026-12-25'),
    });
    mockDb.notifications = [{ id: 'alert', periodId: 'new-0' }];

    await financialPeriodService.reopenPeriod(USER);

    expect(mockDb.periods.some((p) => p.id === 'new-0')).toBe(false);
    expect(mockDb.notifications).toEqual([{ id: 'alert', periodId: 'dec' }]);
    expect(placement()).toEqual(before);
  });

  it('undoes only the last close', async () => {
    await financialPeriodService.closePeriod(USER, {
      lastDay: spMidnight('2026-12-10'),
      expectedEnd: spMidnight('2026-12-14'),
    });
    await financialPeriodService.closePeriod(USER, {
      lastDay: spMidnight('2026-12-15'),
      expectedEnd: spMidnight('2027-01-16'),
    });

    await financialPeriodService.reopenPeriod(USER);

    await expect(financialPeriodService.reopenPeriod(USER)).rejects.toThrow(
      'Não há fechamento para desfazer'
    );
  });

  it('refuses when nothing was closed', async () => {
    await expect(financialPeriodService.reopenPeriod(USER)).rejects.toThrow(
      'Não há fechamento para desfazer'
    );
  });

  it('changes nothing when a row lands in the deleted period meanwhile', async () => {
    await financialPeriodService.closePeriod(USER, {
      lastDay: spMidnight('2026-12-15'),
      expectedEnd: spMidnight('2026-12-25'),
    });
    const before = JSON.stringify({ periods: mockDb.periods, rows: mockDb.rows });
    jest.mocked(financialPeriodRepository.deleteEmptyPeriods).mockResolvedValueOnce(0);

    await expect(financialPeriodService.reopenPeriod(USER)).rejects.toThrow(
      'O período mudou durante a operação'
    );

    expect(JSON.stringify({ periods: mockDb.periods, rows: mockDb.rows })).toBe(before);
  });
});

describe('settleRows', () => {
  it('refiles a row written with a period whose range changed meanwhile', async () => {
    today('2026-12-16');
    mockDb.periods = [
      period('dec', '2026-12-05', '2026-12-16'),
      period('jan', '2026-12-16', '2027-01-16', '2027-01-16'),
    ];
    mockDb.rows = [row('stale', 'dec', '2026-12-16'), row('fine', 'dec', '2026-12-15')];

    await financialPeriodService.settleRows(USER, ['stale', 'fine']);

    expect(placement()).toEqual({ stale: 'jan', fine: 'dec' });
    expect(financialPeriodRepository.setTransactionsPeriod).toHaveBeenCalledTimes(1);
  });
});

describe('startFinancialPeriodUseCase', () => {
  const start = (startDate: string, expectedEnd: string) =>
    startFinancialPeriodUseCase(USER, {
      startDate: spMidnight(startDate),
      expectedEnd: spMidnight(expectedEnd),
    });

  const openId = () => mockDb.periods.find((p) => p.expectedEnd)!.id;

  const assertConsistent = () => {
    const sorted = [...mockDb.periods].sort(
      (a, b) => a.startDate.getTime() - b.startDate.getTime()
    );
    sorted.slice(1).forEach((p, index) => {
      expect(spDayString(p.startDate)).toBe(spDayString(sorted[index]!.endDate));
    });
    expect(sorted.filter((p) => p.expectedEnd)).toHaveLength(1);
    for (const stored of mockDb.rows) {
      const found = containing(sorted, referenceDateOf(stored));
      expect([stored.id, stored.periodId]).toEqual([stored.id, found?.id]);
    }
    for (const { periodId } of mockDb.notifications) {
      expect(sorted.map(({ id }) => id)).toContain(periodId);
    }
  };

  const expectNoWrite = () => {
    expect(financialPeriodRepository.insertPeriods).not.toHaveBeenCalled();
    expect(financialPeriodRepository.setRange).not.toHaveBeenCalled();
    expect(financialPeriodRepository.setOpenState).not.toHaveBeenCalled();
    expect(financialPeriodRepository.setTransactionsPeriod).not.toHaveBeenCalled();
  };

  // Período que o primeiro uso cria com os dias padrão (1 a 31).
  const autoOpen = () => period('auto', '2026-12-01', '2027-01-01', '2027-01-01');

  beforeEach(() => today('2026-12-17'));

  it('creates the current period for a new user without any period', async () => {
    const open = await start('2026-12-05', '2027-01-05');

    expect(ranges()).toEqual([[open.id, '2026-12-05', '2027-01-05']]);
    expect(stateOf(open.id)).toEqual({ expectedEnd: '2027-01-05', previousExpectedEnd: null });
    expect(open).toMatchObject({ isOpen: true, isOverdue: false });
    expect(mockDb.firstAccess).toBe(false);
  });

  it('reshapes the open period that first use already created, keeping its id', async () => {
    mockDb.periods = [autoOpen()];

    await start('2026-12-05', '2027-01-05');

    expect(ranges()).toEqual([['auto', '2026-12-05', '2027-01-05']]);
    expect(stateOf('auto')).toEqual({ expectedEnd: '2027-01-05', previousExpectedEnd: null });
    expect(mockDb.firstAccess).toBe(false);
  });

  it('accepts a start in the past month and reprojects the futures', async () => {
    mockDb.periods = [autoOpen(), period('jan', '2027-01-01', '2027-02-01')];

    await start('2026-11-20', '2026-12-20');

    expect(ranges()).toEqual([
      ['auto', '2026-11-20', '2026-12-20'],
      ['jan', '2026-12-20', '2027-01-20'],
    ]);
  });

  it('accepts a start of today', async () => {
    mockDb.periods = [autoOpen()];

    await start('2026-12-17', '2027-01-17');

    expect(ranges()).toEqual([['auto', '2026-12-17', '2027-01-17']]);
  });

  it('ends the open period tomorrow when the expected end already passed', async () => {
    mockDb.periods = [autoOpen()];

    const open = await start('2026-11-05', '2026-12-05');

    expect(ranges()).toEqual([['auto', '2026-11-05', '2026-12-18']]);
    expect(stateOf('auto').expectedEnd).toBe('2026-12-05');
    expect(open.isOverdue).toBe(true);
  });

  it('refuses a start in the future without writing', async () => {
    mockDb.periods = [autoOpen()];

    await expect(start('2026-12-18', '2027-01-18')).rejects.toMatchObject({ status: 400 });

    expect(mockDb.firstAccess).toBe(true);
    expectNoWrite();
  });

  it.each(['2026-12-05', '2026-12-04'])(
    'refuses the expected end %s, not after the start',
    async (expectedEnd) => {
      await expect(start('2026-12-05', expectedEnd)).rejects.toMatchObject({ status: 400 });

      expect(mockDb.firstAccess).toBe(true);
      expectNoWrite();
    }
  );

  it.each([false, null])('refuses with 409 when firstAccess is %s', async (firstAccess) => {
    mockDb.firstAccess = firstAccess;
    mockDb.periods = [autoOpen()];

    await expect(start('2026-12-05', '2027-01-05')).rejects.toMatchObject({ status: 409 });

    expect(ranges()).toEqual([['auto', '2026-12-01', '2027-01-01']]);
    expectNoWrite();
  });

  it('lets only one of two concurrent requests through', async () => {
    const results = await Promise.allSettled([
      start('2026-12-05', '2027-01-05'),
      start('2026-12-10', '2027-01-10'),
    ]);

    expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'rejected']);
    expect(mockDb.periods.map((p) => spDayString(p.startDate))).toEqual(['2026-12-05']);
  });

  // Dias 1 a 31: a regra antiga gravava o fim no último dia do mês, que ficava sem período.
  it('closes the gaps of legacy periods before re-filing the rows', async () => {
    mockDb.days = { financialDayStart: 1, financialDayEnd: 31 };
    mockDb.periods = [
      period('oct', '2026-10-01', '2026-10-31'),
      period('nov', '2026-11-01', '2026-11-30'),
      period('dec', '2026-12-01', '2026-12-31'),
    ];
    mockDb.rows = [row('last-day', 'oct', '2026-10-31')];

    await start('2026-12-16', '2027-01-16');

    expect(placement()).toEqual({ 'last-day': 'oct' });
    assertConsistent();
  });

  // Onboarding abandonado: o aberto ficou vencido porque nenhuma rota o estendeu.
  it.each([
    ['with a stored future', [period('jan', '2027-01-01', '2027-02-01')], 'jan'],
    ['without any future', [], 'new-0'],
  ])('keeps a stale open period as the previous one, %s', async (_case, futures, expected) => {
    today('2027-01-03');
    mockDb.periods = [autoOpen(), ...futures];
    mockDb.rows = [row('dec', 'auto', '2026-12-10')];
    if (futures.length > 0) mockDb.rows.push(row('jan', 'jan', '2027-01-03'));

    await start('2027-01-03', '2027-02-03');

    expect(ranges()).toEqual([
      ['auto', '2026-12-01', '2027-01-03'],
      [expected, '2027-01-03', '2027-02-03'],
    ]);
    expect(stateOf('auto')).toEqual({ expectedEnd: null, previousExpectedEnd: null });
    assertConsistent();
  });

  describe('with rows', () => {
    beforeEach(() => {
      mockDb.periods = [
        period('nov', '2026-11-01', '2026-12-01'),
        autoOpen(),
        period('jan', '2027-01-01', '2027-02-01'),
      ];
      mockDb.rows = [
        row('oct', 'nov', '2026-11-03'),
        row('late-nov', 'nov', '2026-11-20'),
        row('early-dec', 'auto', '2026-12-02'),
        row('mid-dec', 'auto', '2026-12-10'),
        cardRow('card', 'auto', '2026-12-12', '2027-01-05'),
        salaryRow('salary', 'auto', '2026-12-16'),
        row('next', 'jan', '2027-01-15'),
      ];
      mockDb.notifications = [{ id: 'n1', periodId: 'jan' }];
    });

    it('stretches the previous period when the start is later than the open one', async () => {
      await start('2026-12-08', '2027-01-08');

      expect(ranges()).toEqual([
        ['nov', '2026-11-01', '2026-12-08'],
        ['auto', '2026-12-08', '2027-01-08'],
        ['jan', '2027-01-08', '2027-02-08'],
      ]);
      expect(placement()).toMatchObject({ 'early-dec': 'nov', 'mid-dec': 'auto', next: 'jan' });
      assertConsistent();
    });

    it('cuts the previous period when the start falls inside it', async () => {
      await start('2026-11-15', '2026-12-20');

      expect(ranges()).toEqual([
        ['nov', '2026-11-01', '2026-11-15'],
        ['auto', '2026-11-15', '2026-12-20'],
        ['jan', '2026-12-20', '2027-01-20'],
      ]);
      expect(placement()).toMatchObject({ oct: 'nov', 'late-nov': 'auto', 'early-dec': 'auto' });
      assertConsistent();
    });

    it('absorbs a period that starts inside the new open one and keeps its notification', async () => {
      mockDb.notifications.push({ id: 'n2', periodId: 'nov' });

      await start('2026-11-01', '2026-12-20');

      expect(ranges()).toEqual([
        ['auto', '2026-11-01', '2026-12-20'],
        ['jan', '2026-12-20', '2027-01-20'],
      ]);
      expect(mockDb.notifications).toEqual([
        { id: 'n1', periodId: 'jan' },
        { id: 'n2', periodId: openId() },
      ]);
      assertConsistent();
    });

    it('creates monthly periods for rows left before the first one', async () => {
      mockDb.periods = [autoOpen()];
      mockDb.rows = [row('old', 'auto', '2026-12-02'), row('new', 'auto', '2026-12-16')];
      mockDb.notifications = [];

      await start('2026-12-15', '2027-01-15');

      expect(ranges()).toEqual([
        [mockDb.periods.find((p) => p.id !== 'auto')!.id, '2026-11-15', '2026-12-15'],
        ['auto', '2026-12-15', '2027-01-15'],
      ]);
      assertConsistent();
    });

    it('creates the following period for rows past the new open end', async () => {
      mockDb.periods = [autoOpen()];
      mockDb.rows = [row('tail', 'auto', '2026-12-28')];
      mockDb.notifications = [];

      await start('2026-11-20', '2026-12-20');

      expect(mockDb.periods.find((p) => p.id !== 'auto')).toMatchObject({
        startDate: spMidnight('2026-12-20'),
        endDate: spMidnight('2027-01-20'),
      });
      assertConsistent();
    });

    it('leaves no earlier close to be undone', async () => {
      await financialPeriodService.closePeriod(USER, {
        lastDay: spMidnight('2026-12-15'),
        expectedEnd: spMidnight('2027-01-16'),
      });

      await start('2026-12-16', '2027-01-16');

      await expect(financialPeriodService.reopenPeriod(USER)).rejects.toThrow(
        'Não há fechamento para desfazer'
      );
      assertConsistent();
    });

    it('succeeds again when firstAccess stayed true after the timeline was written', async () => {
      await start('2026-11-15', '2026-12-20');
      const written = { periods: ranges(), rows: placement() };
      mockDb.firstAccess = true;

      await start('2026-11-15', '2026-12-20');

      expect({ periods: ranges(), rows: placement() }).toEqual(written);
      expect(mockDb.firstAccess).toBe(false);
    });

    it('changes nothing when a write fails in the middle', async () => {
      const before = { periods: ranges(), rows: placement() };
      jest
        .mocked(financialPeriodRepository.setTransactionsPeriod)
        .mockRejectedValueOnce(new Error('boom'));

      await expect(start('2026-11-15', '2026-12-20')).rejects.toThrow('boom');

      expect({ periods: ranges(), rows: placement() }).toEqual(before);
      expect(mockDb.firstAccess).toBe(true);
    });
  });
});
