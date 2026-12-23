import {
  spMidnight,
  spMidnightOf,
  spMidnightPlusDays,
  spParts,
} from '../../../src/core/helpers/dates';
import { getCurrentFinancialPeriod } from '../../../src/modules/financial-period/helpers/financial-period';
import { containing } from '../../../src/modules/financial-period/helpers/timeline';
import {
  exclusiveEndOf,
  parseArgs,
  planTimeline as planWithDays,
  sameTotals,
} from '../../../src/scripts/open-current-period';
import type {
  TimelineActivity,
  TimelinePeriod,
} from '../../../src/scripts/open-current-period.types';

jest.mock('@infra/db', () => ({ db: {}, disconnectDB: jest.fn() }));

const period = (id: string, start: string, end: string): TimelinePeriod => ({
  id,
  startDate: spMidnight(start),
  endDate: spMidnight(end),
  expectedEnd: null,
});

const activity = (transactionPeriodIds: string[] = [], bills: string[] = []): TimelineActivity => ({
  transactionPeriodIds,
  billDates: bills.map((day) => spMidnight(day)),
});

const today = spMidnight('2026-12-16');

const daysOf = (financialDayStart: number, financialDayEnd: number) => ({
  financialDayStart,
  financialDayEnd,
});

const planTimeline = (
  periods: TimelinePeriod[],
  done: TimelineActivity,
  at: Date,
  days = daysOf(1, 31)
) => planWithDays(periods, done, at, days);

const emptyWrites = {
  openId: null,
  expectedEnd: null,
  deleteIds: [],
  endUpdates: [],
  notificationMoves: [],
  fills: [],
};

// Configuração padrão (dias 1 a 31): o fim gravado é o último dia do período.
const monthly = [
  period('oct', '2026-10-01', '2026-10-31'),
  period('nov', '2026-11-01', '2026-11-30'),
  period('dec', '2026-12-01', '2026-12-31'),
];

describe('exclusiveEndOf', () => {
  const endOf = (start: string, end: string, days: ReturnType<typeof daysOf>) =>
    exclusiveEndOf(period('p', start, end), days);

  it.each([
    [1, 31, '2026-12-01', '2026-12-31', '2027-01-01'],
    [1, 31, '2026-02-01', '2026-02-28', '2026-03-01'],
    [5, 5, '2026-12-05', '2027-01-05', '2027-01-05'],
    [25, 24, '2026-11-25', '2026-12-24', '2026-12-25'],
    [5, 25, '2026-01-05', '2026-01-25', '2026-02-05'],
    [30, 29, '2026-01-30', '2026-02-28', '2026-03-01'],
    [30, 29, '2026-02-28', '2026-03-29', '2026-03-30'],
    [31, 30, '2026-04-30', '2026-05-30', '2026-05-31'],
    [31, 31, '2026-01-31', '2026-02-28', '2026-03-01'],
    [31, 31, '2026-02-28', '2026-03-31', '2026-03-31'],
    [30, 30, '2026-01-30', '2026-02-28', '2026-03-01'],
  ])('dias %i a %i: [%s, %s] termina em %s', (first, last, start, end, expected) => {
    expect(endOf(start, end, daysOf(first, last))).toEqual(spMidnight(expected));
  });

  it.each([
    ['2026-11-01', '2026-11-30', '2026-12-01'],
    ['2026-02-01', '2026-02-28', '2026-03-01'],
    ['2026-12-05', '2027-01-05', '2027-01-05'],
  ])('gravado com outros dias, [%s, %s] ainda termina em %s', (start, end, expected) => {
    expect(endOf(start, end, daysOf(10, 10))).toEqual(spMidnight(expected));
  });

  it.each([
    ['2026-04-30', '2026-05-30'],
    ['2026-02-28', '2026-03-29'],
  ])('gravado com outros dias e ambíguo, [%s, %s] não tem limite', (start, end) => {
    expect(endOf(start, end, daysOf(1, 31))).toBeNull();
  });
});

describe('planTimeline contra a regra de gravação', () => {
  const DAYS = [1, 5, 15, 25, 28, 29, 30, 31];
  const pairs = DAYS.flatMap((first) => DAYS.map((last) => [first, last] as const));

  // Cada lançamento tem de ficar no período cujo intervalo contém a data dele.
  it.each(pairs)('dias %i a %i', (first, last) => {
    const rule = (date: Date) => getCurrentFinancialPeriod(first, last, date);
    const periods: TimelinePeriod[] = Array.from({ length: 13 }, (_, month) => ({
      id: `m${month}`,
      ...rule(spMidnightOf(2026, month, 15)),
      expectedEnd: null,
    }));
    const done = activity(periods.map(({ id }) => id));

    const plan = planTimeline(periods, done, spMidnight('2026-06-15'), daysOf(first, last));

    // Início 29 ou mais: o período que começa no dia cortado de fevereiro não tem esse dia.
    expect(plan.conflicts.length > 0).toBe(first >= 29);
    if (plan.conflicts.length > 0) return;
    const ends = new Map(plan.endUpdates.map(({ id, endDate }) => [id, endDate]));
    const line = periods.map((stored) => {
      const endDate = ends.get(stored.id);
      if (!endDate) return stored;
      return { ...stored, endDate };
    });
    const mismatches: Date[] = [];
    const from = spParts(line[0]!.startDate);
    for (let offset = 0; ; offset++) {
      const date = spMidnightPlusDays(from.year, from.month, from.day, offset);
      if (date >= line[line.length - 1]!.endDate) break;
      const found = containing(line, date);
      if (found?.startDate.getTime() !== rule(date).startDate.getTime()) mismatches.push(date);
    }
    expect(mismatches).toEqual([]);
  });
});

describe('exclusiveEndOf contra a regra de gravação', () => {
  const DAYS = [1, 5, 15, 25, 28, 29, 30, 31];
  const pairs = DAYS.flatMap((first) => DAYS.map((last) => [first, last] as const));
  const WRONG_DAYS = [daysOf(10, 10), daysOf(1, 31)];
  const nextDay = (date: Date) => {
    const { year, month, day } = spParts(date);
    return spMidnightPlusDays(year, month, day, 1);
  };

  const storedBy = (first: number, last: number) =>
    Array.from({ length: 13 }, (_, month) =>
      getCurrentFinancialPeriod(first, last, spMidnightOf(2026, month, 15))
    );

  // Vale também para o início 29 ou mais, que a linha do tempo só reporta como conflito.
  it.each(pairs)('dias %i a %i: cada data fica antes do fim do período dela', (first, last) => {
    const rule = (date: Date) => getCurrentFinancialPeriod(first, last, date);
    const ends = new Map(
      storedBy(first, last).map((stored) => [
        stored.startDate.getTime(),
        exclusiveEndOf(stored, daysOf(first, last)),
      ])
    );
    const wrong: Date[] = [];
    let checked = 0;
    for (let offset = 0; offset < 365; offset++) {
      const date = spMidnightPlusDays(2026, 0, 1, offset);
      const start = rule(date).startDate.getTime();
      const end = ends.get(start);
      if (end === undefined) continue;
      checked++;
      const tomorrow = nextDay(date);
      const changes = rule(tomorrow).startDate.getTime() !== start;
      if (!end || date >= end || (changes && end.getTime() !== tomorrow.getTime()))
        wrong.push(date);
    }
    expect(wrong).toEqual([]);
    expect(checked).toBeGreaterThan(300);
  });

  it.each(pairs)('dias %i a %i: com outros dias, acerta ou não responde', (first, last) => {
    const guesses = storedBy(first, last).flatMap((stored) => {
      const right = exclusiveEndOf(stored, daysOf(first, last))!.getTime();
      return WRONG_DAYS.flatMap((days) => {
        const found = exclusiveEndOf(stored, days);
        if (!found || found.getTime() === right) return [];
        return [{ start: stored.startDate, found }];
      });
    });
    expect(guesses).toEqual([]);
  });
});

describe('planTimeline', () => {
  it('abre o período que contém hoje e torna exclusivo o fim dos encadeados', () => {
    expect(planTimeline(monthly, activity(['oct', 'nov', 'dec']), today)).toEqual({
      openId: 'dec',
      expectedEnd: spMidnight('2027-01-01'),
      deleteIds: [],
      conflicts: [],
      endUpdates: [
        { id: 'oct', endDate: spMidnight('2026-11-01') },
        { id: 'nov', endDate: spMidnight('2026-12-01') },
        { id: 'dec', endDate: spMidnight('2027-01-01') },
      ],
      notificationMoves: [],
      fills: [],
    });
  });

  it('mantém o fim atual quando ele já é o início do seguinte', () => {
    const periods = [
      period('nov', '2026-11-05', '2026-12-05'),
      period('dec', '2026-12-05', '2027-01-05'),
    ];

    expect(planTimeline(periods, activity(['nov']), today)).toEqual({
      openId: 'dec',
      expectedEnd: spMidnight('2027-01-05'),
      deleteIds: [],
      conflicts: [],
      endUpdates: [],
      notificationMoves: [],
      fills: [],
    });
  });

  it('abre o período no último dia dele', () => {
    const plan = planTimeline(monthly, activity(), spMidnight('2026-12-31'));

    expect(plan.openId).toBe('dec');
  });

  it('apaga o sobreposto sem transação e sem fatura informada', () => {
    const periods = [...monthly, period('old', '2026-11-10', '2026-12-09')];

    const plan = planTimeline(periods, activity(['nov', 'dec']), today);

    expect(plan.openId).toBe('dec');
    expect(plan.deleteIds).toEqual(['old']);
    expect(plan.conflicts).toEqual([]);
  });

  it('com sobreposto que tem movimento, não grava nada', () => {
    const periods = [...monthly, period('old', '2026-11-10', '2026-12-09')];

    expect(planTimeline(periods, activity(['old', 'nov', 'dec']), today)).toEqual({
      ...emptyWrites,
      conflicts: [{ id: 'old', reason: 'overlap' }],
    });
  });

  it('keeps a period that only has an informed bill and fills the hole after it', () => {
    const periods = [period('aug', '2026-08-01', '2026-08-31'), ...monthly];

    const plan = planTimeline(periods, activity([], ['2026-08-25']), today);

    expect(plan.conflicts).toEqual([]);
    expect(plan.deleteIds).toEqual([]);
    expect(plan.fills).toEqual([
      { startDate: spMidnight('2026-09-01'), endDate: spMidnight('2026-10-01') },
    ]);
  });

  it('apaga o sobreposto vazio quando a fatura informada já cabe num encadeado', () => {
    const periods = [...monthly, period('old', '2026-11-10', '2026-12-09')];

    const plan = planTimeline(periods, activity([], ['2026-11-25']), today);

    expect(plan.deleteIds).toEqual(['old']);
    expect(plan.conflicts).toEqual([]);
  });

  it('apaga o período vazio solto antes de um buraco', () => {
    const periods = [period('aug', '2026-08-01', '2026-08-31'), ...monthly];

    expect(planTimeline(periods, activity(['oct']), today).deleteIds).toEqual(['aug']);
  });

  it('keeps a period with transactions loose before a hole, with no conflict', () => {
    const periods = [period('aug', '2026-08-01', '2026-08-31'), ...monthly];

    const plan = planTimeline(periods, activity(['aug']), today);

    expect(plan.conflicts).toEqual([]);
    expect(plan.deleteIds).toEqual([]);
    expect(plan.fills).toEqual([
      { startDate: spMidnight('2026-09-01'), endDate: spMidnight('2026-10-01') },
    ]);
  });

  it('keeps the history from before a change of days and fills the hole up to the open period', () => {
    const periods = [
      period('oct', '2026-10-01', '2026-10-31'),
      period('nov', '2026-11-01', '2026-11-30'),
      { ...period('dec', '2026-12-05', '2027-01-05'), expectedEnd: spMidnight('2027-01-05') },
    ];

    const plan = planTimeline(periods, activity(['oct', 'nov', 'dec']), today);

    expect(plan.openId).toBe('dec');
    expect(plan.conflicts).toEqual([]);
    expect(plan.deleteIds).toEqual([]);
    expect(plan.fills).toEqual([
      { startDate: spMidnight('2026-12-01'), endDate: spMidnight('2026-12-05') },
    ]);
  });

  it('still stops when history with transactions overlaps another period', () => {
    const periods = [...monthly, period('old', '2026-10-15', '2026-11-14')];

    expect(planTimeline(periods, activity(['oct', 'old']), today).conflicts).toEqual([
      { id: 'old', reason: 'overlap' },
    ]);
  });

  it('mantém os períodos futuros encadeados, com ou sem movimento', () => {
    const periods = [
      ...monthly,
      period('jan', '2027-01-01', '2027-01-31'),
      period('feb', '2027-02-01', '2027-02-28'),
    ];

    const plan = planTimeline(periods, activity(['feb']), today);

    expect(plan.openId).toBe('dec');
    expect(plan.deleteIds).toEqual([]);
    expect(plan.conflicts).toEqual([]);
    expect(plan.endUpdates).toContainEqual({ id: 'feb', endDate: spMidnight('2027-03-01') });
  });

  it('mantém o futuro com movimento depois de um buraco', () => {
    const periods = [...monthly, period('mar', '2027-03-01', '2027-03-31')];

    const plan = planTimeline(periods, activity(['mar']), today);

    expect(plan.deleteIds).toEqual([]);
    expect(plan.conflicts).toEqual([]);
    expect(plan.endUpdates).toContainEqual({ id: 'mar', endDate: spMidnight('2027-04-01') });
  });

  it('não abre buraco novo entre futuros encadeados depois de um buraco', () => {
    const periods = [
      ...monthly,
      period('mar', '2027-03-01', '2027-03-31'),
      period('apr', '2027-04-01', '2027-04-30'),
      period('may', '2027-05-01', '2027-05-31'),
    ];

    const plan = planTimeline(periods, activity(['mar', 'may']), today);

    expect(plan.deleteIds).toEqual([]);
    expect(plan.conflicts).toEqual([]);
  });

  it('lista o futuro com movimento que se sobrepõe a outro', () => {
    const periods = [
      ...monthly,
      period('jan', '2027-01-01', '2027-01-31'),
      period('other', '2027-01-10', '2027-02-09'),
    ];

    expect(planTimeline(periods, activity(['jan', 'other']), today).conflicts).toEqual([
      { id: 'other', reason: 'overlap' },
    ]);
  });

  it('entre dois que contêm hoje, abre o que tem transação', () => {
    const periods = [...monthly, period('new', '2026-12-10', '2027-01-09')];

    const plan = planTimeline(periods, activity(['dec']), today);

    expect(plan.openId).toBe('dec');
    expect(plan.deleteIds).toEqual(['new']);
  });

  it('entre dois que contêm hoje sem transação, abre o de início mais recente', () => {
    const periods = [
      period('dec', '2026-12-01', '2026-12-31'),
      period('new', '2026-12-10', '2027-01-09'),
    ];

    const plan = planTimeline(periods, activity(), today);

    expect(plan.openId).toBe('new');
    expect(plan.deleteIds).toEqual(['dec']);
  });

  it('não troca o histórico por um período novo e vazio', () => {
    const periods = [...monthly, period('new', '2026-12-10', '2027-01-09')];

    const plan = planTimeline(periods, activity(['oct', 'nov']), today);

    expect(plan.openId).toBe('dec');
    expect(plan.deleteIds).toEqual(['new']);
  });

  it('com transação nos dois que contêm hoje, não grava nada', () => {
    const periods = [...monthly, period('new', '2026-12-10', '2027-01-09')];

    const plan = planTimeline(periods, activity(['dec', 'new']), today);

    expect(plan.openId).toBeNull();
    expect(plan.conflicts).toHaveLength(1);
  });

  describe('com dois períodos terminando no início do aberto', () => {
    // Ciclo trocado de 1 a 31 para 1 a 1: o mesmo mês gravado duas vezes.
    const forked = [
      period('dec', '2026-12-01', '2026-12-31'),
      period('nov', '2026-11-01', '2026-11-30'),
      period('other', '2026-11-01', '2026-12-01'),
    ];

    it('mantém o que tem transação e apaga o vazio', () => {
      expect(planTimeline(forked, activity(['other']), today).deleteIds).toEqual(['nov']);
      expect(planTimeline(forked, activity(['nov']), today).deleteIds).toEqual(['other']);
    });

    it('com movimento nos dois, não grava nada', () => {
      expect(planTimeline(forked, activity(['nov', 'other']), today)).toEqual({
        ...emptyWrites,
        conflicts: [{ id: 'other', reason: 'overlap' }],
      });
    });

    it('com o mesmo movimento, mantém a cadeia mais longa', () => {
      const periods = [
        period('mar', '2026-03-01', '2026-03-31'),
        period('short', '2026-02-01', '2026-02-28'),
        period('clamped', '2026-01-31', '2026-02-28'),
        period('jan', '2025-12-31', '2026-01-31'),
      ];

      const plan = planTimeline(periods, activity(), spMidnight('2026-03-16'));

      expect(plan.deleteIds).toEqual(['short']);
    });
  });

  it.each([
    ['2026-12-05', 'dec'],
    ['2027-01-05', 'jan'],
  ])('em ciclo 5 a 5, o dia %s é do período que começa nele', (day, openId) => {
    const periods = [
      period('nov', '2026-11-05', '2026-12-05'),
      period('dec', '2026-12-05', '2027-01-05'),
      period('jan', '2027-01-05', '2027-02-05'),
    ];

    expect(planTimeline(periods, activity(), spMidnight(day), daysOf(5, 5)).openId).toBe(openId);
  });

  it('lista o sobreposto com fatura informada fora de todo período mantido', () => {
    const periods = [...monthly, period('old', '2026-09-10', '2026-10-09')];

    expect(planTimeline(periods, activity(['oct'], ['2026-09-15']), today).conflicts).toEqual([
      { id: 'old', reason: 'overlap' },
    ]);
  });

  it('move as notificações do apagado para o mantido que contém o início dele', () => {
    const periods = [...monthly, period('old', '2026-11-10', '2026-12-09')];

    expect(planTimeline(periods, activity(), today).notificationMoves).toEqual([
      { fromId: 'old', toId: 'nov' },
    ]);
  });

  it('deixa sem período as notificações do apagado fora da linha', () => {
    const periods = [period('aug', '2026-08-01', '2026-08-31'), ...monthly];

    expect(planTimeline(periods, activity(['oct']), today).notificationMoves).toEqual([
      { fromId: 'aug', toId: null },
    ]);
  });

  describe('buracos', () => {
    const range = (start: string, end: string) => ({
      startDate: spMidnight(start),
      endDate: spMidnight(end),
    });
    const fillsBefore = (start: string, end: string) =>
      planTimeline([...monthly, period('next', start, end)], activity(['next']), today).fills;

    it('preenche com períodos mensais', () => {
      expect(fillsBefore('2027-03-01', '2027-03-31')).toEqual([
        range('2027-01-01', '2027-02-01'),
        range('2027-02-01', '2027-03-01'),
      ]);
    });

    it('corta o último no início do seguinte', () => {
      expect(fillsBefore('2027-02-10', '2027-03-09')).toEqual([
        range('2027-01-01', '2027-02-01'),
        range('2027-02-01', '2027-02-10'),
      ]);
    });

    it('cobre um buraco de um dia', () => {
      expect(fillsBefore('2027-01-02', '2027-02-01')).toEqual([range('2027-01-01', '2027-01-02')]);
    });

    it('não cria nada sem buraco', () => {
      expect(fillsBefore('2027-01-01', '2027-01-31')).toEqual([]);
    });
  });

  it('lista o período com movimento e limite ambíguo, e apaga o vazio', () => {
    const periods = [period('amb', '2026-04-30', '2026-05-30'), ...monthly];

    expect(planTimeline(periods, activity(['amb']), today).conflicts).toEqual([
      { id: 'amb', reason: 'boundary' },
    ]);
    expect(planTimeline(periods, activity(), today).deleteIds).toEqual(['amb']);
  });

  it('em ciclo 31 a 31, o período que começa no dia cortado conflita com o anterior', () => {
    const periods = [
      period('jan', '2026-01-31', '2026-02-28'),
      period('feb', '2026-02-28', '2026-03-31'),
    ];

    const plan = planTimeline(
      periods,
      activity(['jan', 'feb']),
      spMidnight('2026-03-16'),
      daysOf(31, 31)
    );

    expect(plan.conflicts).toEqual([{ id: 'jan', reason: 'overlap' }]);
  });

  it('sem período contendo hoje, não abre nem apaga', () => {
    const periods = [period('oct', '2026-10-01', '2026-10-31')];

    expect(planTimeline(periods, activity(), today)).toEqual({ ...emptyWrites, conflicts: [] });
  });
});

// Aplica o plano numa cópia, como applyPlan faria no banco.
const applied = (periods: TimelinePeriod[], plan: ReturnType<typeof planTimeline>) => {
  const ends = new Map(plan.endUpdates.map(({ id, endDate }) => [id, endDate]));
  const kept = periods
    .filter(({ id }) => !plan.deleteIds.includes(id))
    .map((stored) => {
      const next = { ...stored };
      const endDate = ends.get(stored.id);
      if (endDate) next.endDate = endDate;
      if (stored.id === plan.openId) next.expectedEnd = plan.expectedEnd;
      return next;
    });
  const fills = plan.fills.map((range, index) => ({
    id: `fill${index}`,
    ...range,
    expectedEnd: null,
  }));
  return [...kept, ...fills];
};

describe('planTimeline depois que o app abriu o período', () => {
  const opened = (id: string, start: string, end: string, expected = end): TimelinePeriod => ({
    ...period(id, start, end),
    expectedEnd: spMidnight(expected),
  });

  it('mantém o aberto e a data prevista dele, sem mexer nos fins de 5 a 5', () => {
    const periods = [
      period('nov', '2026-11-05', '2026-12-05'),
      opened('dec', '2026-12-05', '2027-01-05'),
      period('jan', '2027-01-05', '2027-02-05'),
    ];

    expect(planTimeline(periods, activity(['nov', 'dec']), today, daysOf(5, 5))).toEqual({
      ...emptyWrites,
      openId: 'dec',
      expectedEnd: spMidnight('2027-01-05'),
      conflicts: [],
    });
  });

  it('não soma outro dia aos fins que o app já tornou exclusivos com 1 a 31', () => {
    const periods = [
      period('nov', '2026-11-01', '2026-12-01'),
      opened('dec', '2026-12-01', '2027-01-01'),
      period('jan', '2027-01-01', '2027-02-01'),
    ];

    const plan = planTimeline(periods, activity(['nov', 'dec']), today, daysOf(1, 31));

    expect(plan.openId).toBe('dec');
    expect(plan.endUpdates).toEqual([]);
    expect(plan.conflicts).toEqual([]);
  });

  it('mantém o aberto estendido depois da data prevista', () => {
    const periods = [
      opened('dec', '2026-12-05', '2027-01-08', '2027-01-05'),
      period('jan', '2027-01-08', '2027-02-05'),
    ];

    const plan = planTimeline(periods, activity(['dec']), spMidnight('2027-01-07'), daysOf(5, 5));

    expect(plan.openId).toBe('dec');
    expect(plan.expectedEnd).toEqual(spMidnight('2027-01-05'));
    expect(plan.endUpdates).toEqual([]);
    expect(plan.conflicts).toEqual([]);
  });

  it('faz a limpeza: apaga o sobreposto vazio, move as notificações e preenche o buraco', () => {
    const periods = [
      period('old', '2026-11-10', '2026-12-09'),
      period('nov', '2026-11-05', '2026-12-05'),
      opened('dec', '2026-12-05', '2027-01-05'),
      period('mar', '2027-03-05', '2027-04-05'),
    ];

    const plan = planTimeline(periods, activity(['nov', 'mar']), today, daysOf(5, 5));

    expect(plan.openId).toBe('dec');
    expect(plan.conflicts).toEqual([]);
    expect(plan.deleteIds).toEqual(['old']);
    expect(plan.notificationMoves).toEqual([{ fromId: 'old', toId: 'nov' }]);
    expect(plan.fills).toEqual([
      { startDate: spMidnight('2027-01-05'), endDate: spMidnight('2027-02-05') },
      { startDate: spMidnight('2027-02-05'), endDate: spMidnight('2027-03-05') },
    ]);
  });

  it('lista o sobreposto com movimento e não grava nada', () => {
    const periods = [
      period('old', '2026-11-01', '2026-11-30'),
      period('nov', '2026-11-05', '2026-12-05'),
      opened('dec', '2026-12-05', '2027-01-05'),
    ];

    expect(planTimeline(periods, activity(['old', 'nov']), today, daysOf(5, 5))).toEqual({
      ...emptyWrites,
      conflicts: [{ id: 'old', reason: 'overlap' }],
    });
  });

  it('com dois períodos abertos, não grava nada', () => {
    const periods = [
      opened('nov', '2026-11-05', '2026-12-05'),
      opened('dec', '2026-12-05', '2027-01-05'),
    ];

    expect(planTimeline(periods, activity(), today, daysOf(5, 5))).toEqual({
      ...emptyWrites,
      conflicts: [
        { id: 'nov', reason: 'open' },
        { id: 'dec', reason: 'open' },
      ],
    });
  });

  it.each([
    [1, 31, monthly],
    [
      5,
      5,
      [
        period('sep', '2026-09-05', '2026-10-05'),
        period('old', '2026-11-01', '2026-11-30'),
        period('nov', '2026-11-05', '2026-12-05'),
        period('dec', '2026-12-05', '2027-01-05'),
      ],
    ],
  ])('dias %i a %i: a segunda rodada não muda nada', (first, last, stored) => {
    const done = activity(['nov', 'dec']);
    const first_ = planTimeline(stored as TimelinePeriod[], done, today, daysOf(first, last));
    const after = applied(stored as TimelinePeriod[], first_);

    const second = planTimeline(after, done, today, daysOf(first, last));

    expect(second).toEqual({
      ...emptyWrites,
      openId: first_.openId,
      expectedEnd: first_.expectedEnd,
      conflicts: [],
    });
  });
});

describe('sameTotals', () => {
  const total = { periodId: 'dec', count: 2, income: 500, expense: 1000 };

  it('aceita os mesmos totais em outra ordem', () => {
    const other = { periodId: 'nov', count: 1, income: 0, expense: 100 };

    expect(sameTotals([total, other], [other, total])).toBe(true);
  });

  it('acusa total diferente ou período que sumiu', () => {
    expect(sameTotals([total], [{ ...total, expense: 900 }])).toBe(false);
    expect(sameTotals([total], [])).toBe(false);
  });
});

describe('parseArgs', () => {
  it('simula por padrão', () => {
    expect(parseArgs(['a@b.com'])).toEqual({ email: 'a@b.com', confirm: false });
    expect(parseArgs(['a@b.com', '--confirm'])).toEqual({ email: 'a@b.com', confirm: true });
  });

  it('ignores the host flag, which only the confirmation reads', () => {
    expect(parseArgs(['a@b.com', '--confirm', '--expect-host=ep.neon.tech'])).toEqual({
      email: 'a@b.com',
      confirm: true,
    });
  });

  it.each([[[]], [['--confirm']], [['a@b.com', '--confrim']], [['a@b.com', '-confirm']]])(
    'rejeita %j',
    (args) => {
      expect(() => parseArgs(args)).toThrow('Uso:');
    }
  );
});
