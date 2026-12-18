import type {
  ClosePeriodInput,
  OpenRange,
  PeriodRange,
  PeriodWindow,
  PlannedPeriod,
  StartPeriodInput,
  TimelineEdit,
  TimelinePeriod,
} from '../financial-period.types';
import {
  effectiveEnd,
  missingPeriods,
  nextDay,
  openOf,
  pickContaining,
  projectFutures,
} from './timeline';

const byStart = (a: PeriodRange, b: PeriodRange) => a.startDate.getTime() - b.startDate.getTime();

const sameRange = (a: PeriodRange, b: PeriodRange) =>
  a.startDate.getTime() === b.startDate.getTime() && a.endDate.getTime() === b.endDate.getTime();

function futuresFrom(periods: TimelinePeriod[], from: Date): TimelinePeriod[] {
  return periods.filter((period) => period.startDate >= from).sort(byStart);
}

// As linhas dos futuros não podem ficar fora da janela refeita.
function coverEnd(from: Date, periods: PeriodRange[]): Date {
  return periods.reduce((end, period) => (period.endDate > end ? period.endDate : end), from);
}

/**
 * Futuros reprojetados a partir da data prevista, mantendo os ids na ordem: o n-ésimo futuro
 * recebe o n-ésimo intervalo e nenhum é apagado. Desfazer reprojeta da prevista anterior e cada
 * id volta ao intervalo que tinha.
 */
function assignFutures(open: OpenRange, ids: string[], coverUntil: Date): PlannedPeriod[] {
  return projectFutures(open, ids.length, coverUntil).map((range, index) => {
    let id: string | null = null;
    if (index < ids.length) id = ids[index]!;
    return { id, ...range, expectedEnd: null, previousExpectedEnd: null };
  });
}

/**
 * Fecha o aberto no último dia. O seguinte que o novo aberto alcança vira o aberto (desfazer o
 * devolve ao lugar de futuro); sem ele, o aberto é um período novo.
 */
export function planClose(
  periods: TimelinePeriod[],
  open: TimelinePeriod,
  { lastDay, expectedEnd }: ClosePeriodInput,
  today: Date
): TimelineEdit {
  const startDate = nextDay(lastDay);
  const next: OpenRange = { startDate, endDate: effectiveEnd(expectedEnd, today), expectedEnd };
  const futures = futuresFrom(periods, open.endDate);
  let ids = futures.map(({ id }) => id);
  let openId: string | null = null;
  const [following] = futures;
  if (following && following.startDate < next.endDate) {
    openId = following.id;
    ids = ids.slice(1);
  }

  const closed: PlannedPeriod = {
    id: open.id,
    startDate: open.startDate,
    endDate: startDate,
    expectedEnd: null,
    previousExpectedEnd: open.expectedEnd,
  };
  return {
    periods: [
      closed,
      { id: openId, ...next, previousExpectedEnd: null },
      ...assignFutures(next, ids, coverEnd(open.endDate, futures)),
    ],
    sourceIds: [open.id, ...futures.map(({ id }) => id)],
    dropIds: [],
    clearPreviousIds: periods
      .filter((period) => period.previousExpectedEnd && period.id !== open.id)
      .map(({ id }) => id),
  };
}

export function planAdjust(
  periods: TimelinePeriod[],
  open: TimelinePeriod,
  expectedEnd: Date,
  today: Date
): TimelineEdit {
  const next: OpenRange = {
    startDate: open.startDate,
    endDate: effectiveEnd(expectedEnd, today),
    expectedEnd,
  };
  const futures = futuresFrom(periods, open.endDate);
  const ids = futures.map(({ id }) => id);
  return {
    periods: [
      { id: open.id, ...next, previousExpectedEnd: null },
      ...assignFutures(next, ids, coverEnd(open.endDate, futures)),
    ],
    sourceIds: [open.id, ...ids],
    dropIds: [],
    clearPreviousIds: [],
  };
}

// Período que não é o aberto nem futuro: sem estado, e nenhum fechamento dele pode ser desfeito.
function pastPeriod(id: string | null, { startDate, endDate }: PeriodRange): PlannedPeriod {
  return { id, startDate, endDate, expectedEnd: null, previousExpectedEnd: null };
}

/**
 * Período atual informado no primeiro acesso. O que começa antes do início fica para trás, com o
 * último indo até ele; o que começa do início até o fim do aberto é absorvido; o resto é futuro
 * reprojetado. `rowDates` são as datas de referência das linhas: todas precisam caber na linha do
 * tempo, com períodos novos antes ou depois se faltar. Aplicar de novo não muda nada.
 */
export function planStart(
  periods: TimelinePeriod[],
  rowDates: Date[],
  { startDate, expectedEnd }: StartPeriodInput,
  today: Date
): TimelineEdit {
  const next: OpenRange = { startDate, endDate: effectiveEnd(expectedEnd, today), expectedEnd };
  let open = openOf(periods);
  // Aberto vencido antes do início (nenhuma rota o estendeu) já é passado: não vira o atual.
  if (open && open.endDate <= startDate) open = null;
  if (!open) open = pickContaining(periods, today);
  let openId: string | null = null;
  let boundary = next.endDate;
  if (open) {
    openId = open.id;
    boundary = open.endDate;
  }
  const others = periods.filter((period) => period.id !== openId).sort(byStart);

  const past = others
    .filter((period) => period.startDate < startDate)
    .map((period) => pastPeriod(period.id, period));
  const previous = past[past.length - 1];
  if (previous) previous.endDate = startDate;

  let first: PeriodRange = { startDate, endDate: expectedEnd };
  if (past[0]) first = past[0];
  let earliest = first.startDate;
  const futures = others.filter((period) => period.startDate >= boundary);
  // As datas das linhas são conhecidas: só elas obrigam a criar período, não os fins antigos.
  let coverUntil = next.endDate;
  for (const date of rowDates) {
    if (date < earliest) earliest = date;
    if (date >= coverUntil) coverUntil = nextDay(date);
  }
  const backward = missingPeriods([first], earliest).map((range) => pastPeriod(null, range));

  return {
    periods: [
      ...backward,
      ...past,
      { id: openId, ...next, previousExpectedEnd: null },
      ...assignFutures(
        next,
        futures.map(({ id }) => id),
        coverUntil
      ),
    ],
    sourceIds: periods.map(({ id }) => id),
    dropIds: others
      .filter((period) => period.startDate >= startDate && period.startDate < boundary)
      .map(({ id }) => id),
    clearPreviousIds: [],
  };
}

/**
 * Reabre o período fechado logo antes do aberto, com a prevista que ele tinha. O aberto volta a
 * ser futuro se passa do fim reaberto; se cabe inteiro nele (o período que o fechamento criou, ou
 * um futuro que a extensão já teria absorvido), sai depois de vazio.
 */
export function planReopen(
  periods: TimelinePeriod[],
  open: TimelinePeriod,
  today: Date
): TimelineEdit | null {
  const closed = periods.find(
    (period) => period.previousExpectedEnd && period.endDate.getTime() === open.startDate.getTime()
  );
  if (!closed || !closed.previousExpectedEnd) return null;

  const reopened: OpenRange = {
    startDate: closed.startDate,
    endDate: effectiveEnd(closed.previousExpectedEnd, today),
    expectedEnd: closed.previousExpectedEnd,
  };
  const futures = futuresFrom(periods, open.endDate);
  let ids = futures.map(({ id }) => id);
  let dropIds = [open.id];
  if (open.endDate > reopened.endDate) {
    ids = [open.id, ...ids];
    dropIds = [];
  }
  return {
    periods: [
      { id: closed.id, ...reopened, previousExpectedEnd: null },
      ...assignFutures(reopened, ids, coverEnd(open.endDate, futures)),
    ],
    sourceIds: [closed.id, open.id, ...futures.map(({ id }) => id)],
    dropIds,
    clearPreviousIds: [],
  };
}

/**
 * Intervalos que mudam, numa ordem que respeita a restrição única (usuário, início, fim): um id só
 * recebe o intervalo de outro depois que esse outro já saiu dele.
 */
export function orderRangeUpdates(
  current: PeriodWindow[],
  targets: PeriodWindow[]
): PeriodWindow[] {
  const held = new Map(current.map((period) => [period.id, period]));
  let pending = targets.filter((target) => {
    const now = held.get(target.id);
    return !now || !sameRange(now, target);
  });
  const ordered: PeriodWindow[] = [];
  while (pending.length > 0) {
    const ready = pending.find(
      (target) =>
        ![...held.values()].some((period) => period.id !== target.id && sameRange(period, target))
    );
    if (!ready) throw new Error('Intervalos de período trocados entre si');
    ordered.push(ready);
    held.set(ready.id, ready);
    pending = pending.filter((target) => target !== ready);
  }
  return ordered;
}
