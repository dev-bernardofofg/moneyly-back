import { spMidnight } from '../../../src/core/helpers/dates';
import {
  findMovedToClosing,
  findRewritten,
  isDueNearPeriodStart,
  parseArgs,
  resolvePeriodMoves,
  summarizePeriods,
  resolveBackfill,
  summarizeBills,
} from '../../../src/scripts/backfill-bill-due-date';
import type { BackfillSourceRow } from '../../../src/scripts/backfill-bill-due-date.types';

jest.mock('@infra/db', () => ({ db: {}, disconnectDB: jest.fn() }));

const card = (dueDay: number | null = 12, closingDay: number | null = 25) => ({
  id: 'card-1',
  closingDay,
  dueDay,
});

const row = (data: Partial<BackfillSourceRow> = {}): BackfillSourceRow => ({
  id: 'tx-1',
  accountId: 'card-1',
  startDate: spMidnight('2026-01-05'),
  endDate: spMidnight('2026-02-05'),
  type: 'expense',
  title: 'Mercado',
  amount: 1000,
  date: spMidnight('2025-12-20'),
  billDueDate: null,
  ...data,
});

describe('resolveBackfill', () => {
  it('grava o vencimento que cai dentro do período mensal', () => {
    expect(resolveBackfill([row()], [card(12)])).toEqual({
      updates: [{ id: 'tx-1', billDueDate: spMidnight('2026-01-12') }],
      unresolved: [],
    });
  });

  it('acha o vencimento no segundo mês do período', () => {
    const { updates } = resolveBackfill([row()], [card(2)]);

    expect(updates).toEqual([{ id: 'tx-1', billDueDate: spMidnight('2026-02-02') }]);
  });

  it('não deixa a date da compra mudar o resultado', () => {
    const rows = [
      row({ id: 'old', date: spMidnight('2025-03-01') }),
      row({ id: 'new', date: spMidnight('2026-07-30') }),
    ];

    const { updates } = resolveBackfill(rows, [card(12)]);

    expect(updates).toEqual([
      { id: 'old', billDueDate: spMidnight('2026-01-12') },
      { id: 'new', billDueDate: spMidnight('2026-01-12') },
    ]);
  });

  it('recalcula pelo período o vencimento já gravado errado', () => {
    const rows = [row({ billDueDate: spMidnight('2025-03-12') })];

    const { updates } = resolveBackfill(rows, [card(12)]);

    expect(updates).toEqual([{ id: 'tx-1', billDueDate: spMidnight('2026-01-12') }]);
  });

  it('manda para no-due o período sem vencimento', () => {
    const rows = [row({ endDate: spMidnight('2026-01-10') })];

    expect(resolveBackfill(rows, [card(12)])).toEqual({
      updates: [],
      unresolved: [{ id: 'tx-1', reason: 'no-due' }],
    });
  });

  it('manda para no-due a linha sem período', () => {
    const rows = [row({ startDate: null, endDate: null })];

    expect(resolveBackfill(rows, [card(12)]).unresolved).toEqual([
      { id: 'tx-1', reason: 'no-due' },
    ]);
  });

  it('manda para two-dues o período com dois vencimentos', () => {
    const rows = [row({ endDate: spMidnight('2026-02-20') })];

    expect(resolveBackfill(rows, [card(12)])).toEqual({
      updates: [],
      unresolved: [{ id: 'tx-1', reason: 'two-dues' }],
    });
  });

  it('não conta o último dia quando ele abre o período seguinte', () => {
    const { updates, unresolved } = resolveBackfill([row()], [card(5)]);

    expect(updates).toEqual([{ id: 'tx-1', billDueDate: spMidnight('2026-01-05') }]);
    expect(unresolved).toEqual([]);
  });

  it('conta o último dia quando o período seguinte começa depois dele', () => {
    const rows = [row({ startDate: spMidnight('2026-01-01'), endDate: spMidnight('2026-01-31') })];

    const { updates } = resolveBackfill(rows, [card(31)]);

    expect(updates).toEqual([{ id: 'tx-1', billDueDate: spMidnight('2026-01-31') }]);
  });

  it('ignora cartão sem fechamento ou vencimento e linha de outra conta', () => {
    const empty = { updates: [], unresolved: [] };

    expect(resolveBackfill([row()], [card(null)])).toEqual(empty);
    expect(resolveBackfill([row()], [card(12, null)])).toEqual(empty);
    expect(resolveBackfill([row({ accountId: 'checking' })], [card(12)])).toEqual(empty);
  });
});

describe('summarizeBills', () => {
  it('soma por cartão e vencimento, abatendo o estorno', () => {
    const rows = [
      row({ id: 'a', amount: 5000 }),
      row({ id: 'b', amount: 1200, type: 'income' }),
      row({
        id: 'c',
        amount: 700,
        startDate: spMidnight('2025-12-05'),
        endDate: spMidnight('2026-01-05'),
      }),
      row({ id: 'd', amount: 999, startDate: null, endDate: null }),
    ];
    const { updates } = resolveBackfill(rows, [card(12)]);

    expect(summarizeBills(rows, updates)).toEqual([
      { accountId: 'card-1', billDueDate: spMidnight('2025-12-12'), total: 700, count: 1 },
      { accountId: 'card-1', billDueDate: spMidnight('2026-01-12'), total: 3800, count: 2 },
    ]);
  });
});

describe('findRewritten', () => {
  it('lista só a linha que já tinha outro vencimento', () => {
    const rows = [
      row({ id: 'empty' }),
      row({ id: 'same', billDueDate: spMidnight('2026-01-12') }),
      row({ id: 'other', billDueDate: spMidnight('2026-02-12') }),
    ];
    const { updates } = resolveBackfill(rows, [card(12)]);

    expect(findRewritten(rows, updates)).toEqual([
      {
        id: 'other',
        previous: spMidnight('2026-02-12'),
        billDueDate: spMidnight('2026-01-12'),
      },
    ]);
  });
});

describe('isDueNearPeriodStart', () => {
  const nearDays = (startDay: number) =>
    Array.from({ length: 31 }, (_, index) => index + 1).filter((dueDay) =>
      isDueNearPeriodStart(dueDay, startDay)
    );

  it('marca de um a três dias antes do início do período', () => {
    expect(nearDays(5)).toEqual([2, 3, 4]);
    expect(nearDays(10)).toEqual([7, 8, 9]);
  });

  it('dá a volta no mês, contando os meses curtos', () => {
    expect(nearDays(1)).toEqual([26, 27, 28, 29, 30, 31]);
  });

  it('não marca o vencimento no próprio dia do início', () => {
    expect(isDueNearPeriodStart(15, 15)).toBe(false);
  });
});

const period = (start: string, end: string) => ({
  startDate: spMidnight(start),
  endDate: spMidnight(end),
});
const november = period('2025-11-05', '2025-12-05');
const december = period('2025-12-05', '2026-01-05');
const january = period('2026-01-05', '2026-02-05');
const days = { financialDayStart: 5, financialDayEnd: 5 };
// Cartão 25/12: a fatura de 12/01 fecha em 25/12, no período anterior ao do vencimento.
const billed = (data: Partial<BackfillSourceRow> = {}) =>
  row({ ...january, billDueDate: spMidnight('2026-01-12'), ...data });

describe('resolvePeriodMoves', () => {
  it('move para o período do fechamento', () => {
    expect(resolvePeriodMoves([billed()], [card()], days, 'closing')).toEqual({
      moves: [{ id: 'tx-1', period: december }],
      skipped: [],
    });
  });

  it('com --revert devolve o período do vencimento', () => {
    const rows = [billed(december)];

    expect(resolvePeriodMoves(rows, [card()], days, 'billDue')).toEqual({
      moves: [{ id: 'tx-1', period: january }],
      skipped: [],
    });
  });

  it('não move quem já está no período certo, nem deduz pela date', () => {
    const rows = [billed({ ...december, date: spMidnight('2025-03-01') })];

    expect(resolvePeriodMoves(rows, [card()], days, 'closing').moves).toEqual([]);
  });

  it('lista a linha sem fatura e ignora a conta que não é cartão', () => {
    const rows = [row({ id: 'empty' }), billed({ id: 'other', accountId: 'checking' })];

    expect(resolvePeriodMoves(rows, [card()], days, 'closing')).toEqual({
      moves: [],
      skipped: ['empty'],
    });
  });
});

describe('summarizePeriods', () => {
  it('mostra o total de cada período antes e depois, abatendo o estorno', () => {
    const rows = [
      billed({ id: 'a', amount: 5000 }),
      billed({ id: 'b', amount: 1200, type: 'income' }),
      billed({ id: 'kept', amount: 700, ...december, billDueDate: spMidnight('2026-01-12') }),
    ];
    const plan = resolvePeriodMoves(rows, [card()], days, 'closing');

    expect(summarizePeriods(rows, [card()], plan)).toEqual([
      { period: december, before: 700, after: 4500 },
      { period: january, before: 3800, after: 0 },
    ]);
  });
});

describe('findMovedToClosing', () => {
  it('acusa a linha que já conta no período do fechamento', () => {
    expect(findMovedToClosing([billed(december)], [card()])).toEqual(['tx-1']);
  });

  it('não acusa a linha no período do vencimento nem a sem fatura', () => {
    const rows = [billed(), row({ ...november })];

    expect(findMovedToClosing(rows, [card()])).toEqual([]);
  });

  it('não acusa quando fechamento e vencimento caem no mesmo período', () => {
    const rows = [billed({ billDueDate: spMidnight('2026-01-20') })];

    expect(findMovedToClosing(rows, [card(20, 8)])).toEqual([]);
  });

  it('trata o dia da virada como do período que começa nele', () => {
    // Fatura de 05/01 fecha em 25/12; a linha em 05/01 a 05/02 está no período do vencimento.
    const rows = [billed({ billDueDate: spMidnight('2026-01-05') })];

    expect(findMovedToClosing(rows, [card(5)])).toEqual([]);
  });
});

describe('parseArgs', () => {
  it('lê o email e os modos', () => {
    expect(parseArgs(['a@b.com', '--periods', '--revert', '--confirm'])).toEqual({
      email: 'a@b.com',
      confirm: true,
      periods: true,
      revert: true,
    });
  });

  it.each([[['--confirm']], [['a@b.com', '--period']], [['a@b.com', '--revert']]])(
    'recusa %j',
    (args) => {
      expect(() => parseArgs(args)).toThrow('Uso:');
    }
  );
});
