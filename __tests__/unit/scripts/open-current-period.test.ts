import { spMidnight } from '../../../src/core/helpers/dates';
import {
  exclusiveEndOf,
  parseArgs,
  planTimeline,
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

const emptyWrites = { openId: null, expectedEnd: null, deleteIds: [], endUpdates: [] };

// Configuração padrão (dias 1 a 31): o fim gravado é o último dia do período.
const monthly = [
  period('oct', '2026-10-01', '2026-10-31'),
  period('nov', '2026-11-01', '2026-11-30'),
  period('dec', '2026-12-01', '2026-12-31'),
];

describe('exclusiveEndOf', () => {
  it.each([
    ['1 a 31', '2026-12-01', '2026-12-31', '2027-01-01'],
    ['1 a 31 em fevereiro', '2026-02-01', '2026-02-28', '2026-03-01'],
    ['25 a 24', '2026-11-25', '2026-12-24', '2026-12-25'],
    ['5 a 5', '2026-12-05', '2027-01-05', '2027-01-05'],
    ['31 a 31 terminando no mês curto', '2026-01-31', '2026-02-28', '2026-02-28'],
    ['31 a 31 começando no mês curto', '2026-02-28', '2026-03-31', '2026-03-31'],
    ['30 a 30 começando no mês curto', '2026-02-28', '2026-03-30', '2026-03-30'],
  ])('%s', (_, start, end, expected) => {
    expect(exclusiveEndOf(period('p', start, end))).toEqual(spMidnight(expected));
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

  it('não apaga o período que só tem fatura informada', () => {
    const periods = [period('aug', '2026-08-01', '2026-08-31'), ...monthly];

    expect(planTimeline(periods, activity([], ['2026-08-25']), today)).toEqual({
      ...emptyWrites,
      conflicts: [{ id: 'aug', reason: 'gap' }],
    });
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

  it('lista o período com movimento solto antes de um buraco', () => {
    const periods = [period('aug', '2026-08-01', '2026-08-31'), ...monthly];

    expect(planTimeline(periods, activity(['aug']), today).conflicts).toEqual([
      { id: 'aug', reason: 'gap' },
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
    // Ciclos de dias 1 a 31 e 5 a 31: os dois acabam em 30/11, com o fim exclusivo em 01/12.
    const forked = [
      period('dec', '2026-12-01', '2026-12-31'),
      period('nov', '2026-11-01', '2026-11-30'),
      period('other', '2026-11-05', '2026-11-30'),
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
      const periods = [...forked, period('oct', '2026-10-05', '2026-11-05')];

      const plan = planTimeline(periods, activity(), today);

      expect(plan.deleteIds).toEqual(['nov']);
    });
  });

  it('sem período contendo hoje, não abre nem apaga', () => {
    const periods = [period('oct', '2026-10-01', '2026-10-31')];

    expect(planTimeline(periods, activity(), today)).toEqual({ ...emptyWrites, conflicts: [] });
  });

  it('se recusa a rodar quando já existe período aberto', () => {
    const open = { ...period('dec', '2026-12-01', '2027-01-01') };
    open.expectedEnd = spMidnight('2027-01-01');

    expect(() => planTimeline([open], activity(), today)).toThrow('já tem período aberto');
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

  it.each([[[]], [['--confirm']], [['a@b.com', '--confrim']], [['a@b.com', '-confirm']]])(
    'rejeita %j',
    (args) => {
      expect(() => parseArgs(args)).toThrow('Uso:');
    }
  );
});
