/**
 * Monta a linha do tempo de períodos de UM usuário e abre o período que contém hoje. Se o app já
 * abriu um, ele continua aberto com a data prevista que tem, e a limpeza roda do mesmo jeito.
 *
 * Uso: pnpm db:open-periods <email> [--confirm --expect-host=<host>]
 * Os períodos encadeados até o aberto passam a ter endDate exclusivo; o aberto ganha a data prevista
 * (expected_end). Período fora da cadeia sem transação e sem fatura informada é apagado, e as
 * notificações dele mudam de período; com movimento e sobreposto a outro é conflito, e nada é gravado
 * (sem sobreposição ele fica). Buraco que sobrar
 * na linha é preenchido com períodos vazios. O periodId dos lançamentos não muda.
 * Sem --confirm a gravação roda e é desfeita: só mostra o resultado. Faça backup antes de confirmar.
 *
 * Só confirme com a versão do app que lê o endDate exclusivo publicada: a anterior não reconhece o
 * período convertido e cria outro por cima.
 */
import { and, asc, eq, inArray, notExists, sql, TransactionRollbackError } from 'drizzle-orm';
import {
  formatBrazilianDate,
  lastDayOfMonth,
  parseTransactionDate,
  spParts,
} from '@core/helpers/dates';
import { db, disconnectDB } from '@infra/db';
import {
  accounts,
  cardOpenBills,
  financialPeriods,
  notifications,
  transactions,
  users,
} from '@infra/db/schema';
import { closingDateOf } from '@modules/account/helpers/billing-date';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';
import {
  DEFAULT_FINANCIAL_DAY_END,
  DEFAULT_FINANCIAL_DAY_START,
} from '@modules/financial-period/financial-period.constants';
import { assertExpectedHost, isHostFlag, readExpectedHost } from './expected-host.util';
import type { PeriodDays, PeriodRange } from '@modules/financial-period/financial-period.types';
import {
  generatesPeriod,
  legacyBoundaryOf,
} from '@modules/financial-period/helpers/financial-period';
import { containing, lastDayOf, missingPeriods } from '@modules/financial-period/helpers/timeline';
import type {
  DbTransaction,
  LoadedTimeline,
  NotificationCounts,
  NotificationMove,
  OpenPeriodsOptions,
  OpenPeriodsResult,
  PeriodTotal,
  ResultHolder,
  ScriptArgs,
  TimelineActivity,
  TimelineConflict,
  TimelinePeriod,
  TimelinePlan,
} from './open-current-period.types';

const USAGE = 'Uso: pnpm db:open-periods <email> [--confirm --expect-host=<host>]';
const LONGEST_MONTH = 31;

// Último dia de um mês curto pode ser um dia maior cortado.
function dayOptions(date: Date): number[] {
  const { year, month, day } = spParts(date);
  if (day !== lastDayOfMonth(year, month)) return [day];
  return Array.from({ length: LONGEST_MONTH - day + 1 }, (_, index) => day + index);
}

/** Primeiro dia fora do período, pela regra que o gravou. Nulo quando não dá para saber. */
export function exclusiveEndOf(period: PeriodRange, userDays: PeriodDays): Date | null {
  if (generatesPeriod(userDays, period)) return legacyBoundaryOf(userDays, period);
  // Gravado com outros dias: só vale o limite em que todos os dias que o geram concordam.
  const boundaries = new Map<number, Date>();
  for (const financialDayStart of dayOptions(period.startDate)) {
    for (const financialDayEnd of dayOptions(period.endDate)) {
      const days: PeriodDays = { financialDayStart, financialDayEnd };
      if (!generatesPeriod(days, period)) continue;
      const boundary = legacyBoundaryOf(days, period);
      if (!boundary) return null;
      boundaries.set(boundary.getTime(), boundary);
    }
  }
  const [only, other] = [...boundaries.values()];
  if (!only || other) return null;
  return only;
}

const overlaps = (a: PeriodRange, b: PeriodRange) =>
  a.startDate < b.endDate && b.startDate < a.endDate;

// Troca de dia deixa caminhos paralelos: vale o que passa por mais períodos com movimento.
function longestChain(
  from: TimelinePeriod,
  linkedTo: (period: TimelinePeriod) => TimelinePeriod[],
  isActive: (period: TimelinePeriod) => boolean
): TimelinePeriod[] {
  let best: TimelinePeriod[] = [];
  let bestActive = 0;
  for (const next of linkedTo(from)) {
    const chain = [next, ...longestChain(next, linkedTo, isActive)];
    const active = chain.filter(isActive).length;
    if (active > bestActive || (active === bestActive && chain.length > best.length)) {
      best = chain;
      bestActive = active;
    }
  }
  return best;
}

// Períodos vazios, de mês em mês, entre o fim de um mantido e o início do seguinte.
function fillHoles(sorted: TimelinePeriod[]): PeriodRange[] {
  return sorted.flatMap((period, index) => {
    const next = sorted[index + 1];
    if (!next || period.endDate >= next.startDate) return [];
    return missingPeriods([period], lastDayOf(next.startDate)).map(({ startDate, endDate }) => {
      const fill: PeriodRange = { startDate, endDate };
      if (endDate > next.startDate) fill.endDate = next.startDate;
      return fill;
    });
  });
}

function planFrom(
  open: TimelinePeriod,
  periods: TimelinePeriod[],
  unreadable: TimelinePeriod[],
  activity: TimelineActivity
): TimelinePlan {
  const withTransactions = new Set(activity.transactionPeriodIds);
  const isActive = (period: TimelinePeriod) =>
    withTransactions.has(period.id) ||
    activity.billDates.some((date) => containing([period], date));

  const before = (period: TimelinePeriod) =>
    periods.filter(
      (other) =>
        other.startDate < period.startDate && other.endDate.getTime() === period.startDate.getTime()
    );
  const after = (period: TimelinePeriod) =>
    periods.filter(
      (other) =>
        other.endDate > period.endDate && other.startDate.getTime() === period.endDate.getTime()
    );
  const kept = [
    open,
    ...longestChain(open, before, isActive),
    ...longestChain(open, after, isActive),
  ];

  // Futuro com movimento depois de um buraco: não divide dia com ninguém, então fica.
  for (const period of periods) {
    if (period.startDate < open.endDate || !isActive(period)) continue;
    if (kept.some((other) => overlaps(other, period))) continue;
    kept.push(period, ...longestChain(period, after, isActive));
  }

  // Histórico com movimento antes do aberto que não divide dia com ninguém (troca de dias deixa um
  // buraco entre ele e o aberto): fica, e o buraco é preenchido. Só sobreposição com movimento para.
  const past = periods
    .filter((period) => period.startDate < open.startDate && isActive(period))
    .sort((a, b) => b.startDate.getTime() - a.startDate.getTime());
  for (const period of past) {
    if (kept.some((other) => overlaps(other, period))) continue;
    kept.push(period, ...longestChain(period, before, isActive));
  }

  // A fatura informada que já cabe num período mantido não segura outro por cima dele.
  const looseBills = activity.billDates.filter((date) => !containing(kept, date));
  const removed: TimelinePeriod[] = [];
  const conflicts: TimelineConflict[] = [];
  for (const period of periods) {
    if (kept.includes(period)) continue;
    const busy =
      withTransactions.has(period.id) || looseBills.some((date) => containing([period], date));
    if (!busy) removed.push(period);
    else if (kept.some((other) => overlaps(other, period)))
      conflicts.push({ id: period.id, reason: 'overlap' });
    else conflicts.push({ id: period.id, reason: 'gap' });
  }
  // Sem limite conhecido o período não entra na linha: vale o intervalo gravado, com as duas pontas.
  for (const period of unreadable) {
    const busy =
      withTransactions.has(period.id) ||
      looseBills.some((date) => period.startDate <= date && date <= period.endDate);
    if (busy) conflicts.push({ id: period.id, reason: 'boundary' });
    else removed.push(period);
  }

  const notificationMoves: NotificationMove[] = removed.map(({ id, startDate }) => {
    const move: NotificationMove = { fromId: id, toId: null };
    const target = kept.find((other) => containing([other], startDate));
    if (target) move.toId = target.id;
    return move;
  });
  const sorted = kept.sort((a, b) => a.startDate.getTime() - b.startDate.getTime());

  return {
    openId: open.id,
    expectedEnd: open.endDate,
    deleteIds: removed.map(({ id }) => id),
    conflicts,
    endUpdates: sorted.map(({ id, endDate }) => ({ id, endDate })),
    notificationMoves,
    fills: fillHoles(sorted),
  };
}

// Com período aberto, o app já tornou exclusivos os fins dos dias atuais e criou os seguintes ao
// aberto: esses fins não recebem a regra antiga de novo, ela somaria mais um dia. Antes do aberto, só
// recebe a regra o fim que não é o início de outro período.
function readEnd(period: TimelinePeriod, periods: TimelinePeriod[], days: PeriodDays): Date | null {
  const open = periods.find(({ expectedEnd }) => expectedEnd);
  if (!open) return exclusiveEndOf(period, days);
  if (period.startDate >= open.startDate) return period.endDate;
  const isNextStart = periods.some(
    (other) => other !== period && other.startDate.getTime() === period.endDate.getTime()
  );
  if (isNextStart) return period.endDate;
  return exclusiveEndOf(period, days);
}

export function planTimeline(
  periods: TimelinePeriod[],
  activity: TimelineActivity,
  today: Date,
  days: PeriodDays
): TimelinePlan {
  const nothing: TimelinePlan = {
    openId: null,
    expectedEnd: null,
    deleteIds: [],
    conflicts: [],
    endUpdates: [],
    notificationMoves: [],
    fills: [],
  };
  const opened = periods.filter((period) => period.expectedEnd);
  if (opened.length > 1) {
    nothing.conflicts = opened.map(({ id }) => ({ id, reason: 'open' }));
    return nothing;
  }

  const stored = new Map(periods.map((period) => [period.id, period.endDate.getTime()]));
  const normalized: TimelinePeriod[] = [];
  const unreadable: TimelinePeriod[] = [];
  for (const period of periods) {
    const endDate = readEnd(period, periods, days);
    if (endDate) normalized.push({ ...period, endDate });
    else unreadable.push(period);
  }
  const hasTransactions = ({ id }: TimelinePeriod) =>
    Number(activity.transactionPeriodIds.includes(id));

  // O app já abriu um: ele fica aberto, com a data prevista que tem. Senão, entre os que contêm
  // hoje: menos conflitos, depois o que tem transação, depois o que deixa menos buracos, depois o mais novo.
  let candidates = normalized.filter((period) => containing([period], today));
  if (opened.length === 1) candidates = normalized.filter((period) => period.expectedEnd);
  const [best] = candidates
    .map((open) => ({ open, plan: planFrom(open, normalized, unreadable, activity) }))
    .sort(
      (a, b) =>
        a.plan.conflicts.length - b.plan.conflicts.length ||
        hasTransactions(b.open) - hasTransactions(a.open) ||
        a.plan.fills.length - b.plan.fills.length ||
        b.open.startDate.getTime() - a.open.startDate.getTime()
    );

  if (!best) return nothing;
  if (best.plan.conflicts.length > 0) {
    nothing.conflicts = best.plan.conflicts;
    return nothing;
  }

  if (best.open.expectedEnd) best.plan.expectedEnd = best.open.expectedEnd;
  best.plan.endUpdates = best.plan.endUpdates.filter(
    ({ id, endDate }) => stored.get(id) !== endDate.getTime()
  );
  return best.plan;
}

const totalKey = ({ periodId, count, income, expense }: PeriodTotal) =>
  `${periodId}:${count}:${income}:${expense}`;

export function sameTotals(before: PeriodTotal[], after: PeriodTotal[]): boolean {
  return before.map(totalKey).sort().join() === after.map(totalKey).sort().join();
}

const loadPeriods = (tx: DbTransaction, userId: string): Promise<TimelinePeriod[]> =>
  tx
    .select({
      id: financialPeriods.id,
      startDate: financialPeriods.startDate,
      endDate: financialPeriods.endDate,
      expectedEnd: financialPeriods.expectedEnd,
    })
    .from(financialPeriods)
    .where(eq(financialPeriods.userId, userId))
    .orderBy(asc(financialPeriods.startDate));

const loadTotals = (tx: DbTransaction, userId: string): Promise<PeriodTotal[]> =>
  tx
    .select({
      periodId: transactions.periodId,
      count: sql<number>`count(*)::int`,
      income: sql<number>`coalesce(sum(${transactions.amount}) filter (where ${transactions.type} = 'income'), 0)::int`,
      expense: sql<number>`coalesce(sum(${transactions.amount}) filter (where ${transactions.type} = 'expense'), 0)::int`,
    })
    .from(transactions)
    .where(eq(transactions.userId, userId))
    .groupBy(transactions.periodId);

async function countNotifications(tx: DbTransaction, userId: string): Promise<number> {
  const [row] = await tx
    .select({ total: sql<number>`count(*)::int` })
    .from(notifications)
    .where(eq(notifications.userId, userId));
  if (!row) return 0;
  return row.total;
}

async function loadTimeline(tx: DbTransaction, email: string): Promise<LoadedTimeline> {
  const [user] = await tx
    .select({
      id: users.id,
      financialDayStart: users.financialDayStart,
      financialDayEnd: users.financialDayEnd,
    })
    .from(users)
    .where(eq(users.email, email));
  if (!user) throw new Error(`Usuário não encontrado: ${email}`);
  // O app grava a linha do tempo em requisições comuns: as dele esperam o script terminar.
  await financialPeriodRepository.lockTimeline(tx, user.id);
  const days: PeriodDays = {
    financialDayStart: DEFAULT_FINANCIAL_DAY_START,
    financialDayEnd: DEFAULT_FINANCIAL_DAY_END,
  };
  if (user.financialDayStart != null) days.financialDayStart = user.financialDayStart;
  if (user.financialDayEnd != null) days.financialDayEnd = user.financialDayEnd;

  const periods = await loadPeriods(tx, user.id);
  const used = await tx
    .selectDistinct({ periodId: transactions.periodId })
    .from(transactions)
    .where(
      inArray(
        transactions.periodId,
        periods.map((period) => period.id)
      )
    );
  // Cartão arquivado entra: a fatura informada dele também é movimento.
  const bills = await tx
    .select({
      dueDate: cardOpenBills.dueDate,
      closingDay: accounts.closingDay,
      dueDay: accounts.dueDay,
    })
    .from(cardOpenBills)
    .innerJoin(accounts, eq(cardOpenBills.accountId, accounts.id))
    .where(eq(cardOpenBills.userId, user.id));

  return {
    userId: user.id,
    periods,
    days,
    activity: {
      transactionPeriodIds: used.flatMap(({ periodId }) => (periodId ? [periodId] : [])),
      billDates: bills.map(({ dueDate, closingDay, dueDay }) => {
        if (!closingDay || !dueDay) return dueDate;
        return closingDateOf(dueDate, closingDay, dueDay);
      }),
    },
  };
}

async function applyPlan(
  tx: DbTransaction,
  userId: string,
  plan: TimelinePlan,
  periods: TimelinePeriod[]
): Promise<NotificationCounts> {
  const { openId, expectedEnd, deleteIds, endUpdates, notificationMoves, fills } = plan;
  const counts: NotificationCounts = { moved: 0, detached: 0 };
  if (!openId || !expectedEnd) return counts;

  // Antes de apagar: a notificação cairia em cascata junto com o período.
  for (const { fromId, toId } of notificationMoves) {
    const rows = await tx
      .update(notifications)
      .set({ periodId: toId })
      .where(eq(notifications.periodId, fromId))
      .returning({ id: notifications.id });
    if (toId) counts.moved += rows.length;
    else counts.detached += rows.length;
  }

  // Apagar antes: o fim somado de um dia pode coincidir com o de um período que sai.
  if (deleteIds.length > 0) {
    // Apagar período apaga as transações dele em cascata: a condição vale também no banco.
    const deleted = await tx
      .delete(financialPeriods)
      .where(
        and(
          eq(financialPeriods.userId, userId),
          inArray(financialPeriods.id, deleteIds),
          notExists(
            tx
              .select({ id: transactions.id })
              .from(transactions)
              .where(eq(transactions.periodId, financialPeriods.id))
          ),
          notExists(
            tx
              .select({ id: notifications.id })
              .from(notifications)
              .where(eq(notifications.periodId, financialPeriods.id))
          )
        )
      )
      .returning({ id: financialPeriods.id });
    if (deleted.length !== deleteIds.length) {
      throw new Error('Abortado: um período a apagar ainda está em uso. Rode de novo.');
    }
  }

  for (const { id, endDate } of endUpdates) {
    await tx
      .update(financialPeriods)
      .set({ endDate, updatedAt: sql`now()` })
      .where(and(eq(financialPeriods.userId, userId), eq(financialPeriods.id, id)));
  }

  // Depois de apagar e de ajustar os fins: o intervalo novo pode repetir o de um que saiu.
  if (fills.length > 0) {
    await tx
      .insert(financialPeriods)
      .values(
        fills.map(({ startDate, endDate }) => ({ userId, startDate, endDate, isActive: true }))
      );
  }

  // Aberto pelo app: fica como está, a data prevista não muda.
  if (periods.some(({ id, expectedEnd: stored }) => id === openId && stored)) return counts;

  // Trocar os dias desativa períodos: o aberto precisa aparecer na lista.
  await tx
    .update(financialPeriods)
    .set({ expectedEnd, isActive: true, updatedAt: sql`now()` })
    .where(and(eq(financialPeriods.userId, userId), eq(financialPeriods.id, openId)));
  return counts;
}

async function migrate(tx: DbTransaction, email: string): Promise<OpenPeriodsResult> {
  const { userId, periods, activity, days } = await loadTimeline(tx, email);
  const plan = planTimeline(periods, activity, parseTransactionDate(), days);
  const before = await loadTotals(tx, userId);
  const notificationsBefore = await countNotifications(tx, userId);
  const counts = await applyPlan(tx, userId, plan, periods);
  const after = await loadTotals(tx, userId);
  if (!sameTotals(before, after)) {
    throw new Error('Abortado: os totais por período mudariam. Nada foi alterado.');
  }
  const notificationsAfter = await countNotifications(tx, userId);
  if (notificationsAfter !== notificationsBefore) {
    throw new Error('Abortado: notificações seriam apagadas. Nada foi alterado.');
  }
  const periodsAfter = await loadPeriods(tx, userId);
  return { periods, periodsAfter, plan, before, after, notifications: counts };
}

export async function openCurrentPeriod(
  email: string,
  { confirm }: OpenPeriodsOptions
): Promise<OpenPeriodsResult> {
  const holder: ResultHolder = {};
  try {
    await db.transaction(async (tx) => {
      holder.result = await migrate(tx, email);
      // Simulação: desfaz tudo e só devolve os números.
      if (!confirm) tx.rollback();
    });
  } catch (error) {
    if (!(error instanceof TransactionRollbackError) || !holder.result) throw error;
  }
  return holder.result!;
}

export function parseArgs(args: string[]): ScriptArgs {
  const rest = args.filter((arg) => arg !== '--confirm' && !isHostFlag(arg));
  const [email] = rest;
  if (!email || rest.length > 1 || email.startsWith('-')) throw new Error(USAGE);
  return { email, confirm: args.includes('--confirm') };
}

function describeTarget(): string {
  let databaseUrl = '';
  if (process.env.DATABASE_URL != null) databaseUrl = process.env.DATABASE_URL;
  const url = new URL(databaseUrl);
  return `${url.host}${url.pathname}`;
}

const money = (cents: number) => (cents / 100).toFixed(2);

const rangeOf = ({ startDate, endDate }: PeriodRange) =>
  `${formatBrazilianDate(startDate)} a ${formatBrazilianDate(endDate)}`;

function printTotals(periods: TimelinePeriod[], totals: PeriodTotal[]): void {
  const byId = new Map(totals.map((total) => [total.periodId, total]));
  const lines = periods.map((period) => {
    const total = byId.get(period.id);
    let summary = 'sem lançamentos';
    if (total) {
      summary = `${total.count} lançamentos · receitas ${money(total.income)} · despesas ${money(total.expense)}`;
    }
    return `  ${rangeOf(period)} · ${summary}`;
  });
  for (const line of lines) console.log(line);
  const loose = byId.get(null);
  if (loose) console.log(`  sem período · ${loose.count} lançamentos`);
}

function printResult(result: OpenPeriodsResult): void {
  const { periods, periodsAfter, plan, before, after } = result;
  const byId = new Map(periods.map((period) => [period.id, period]));
  const describe = (id: string) => `${rangeOf(byId.get(id)!)} (${id})`;

  console.log('Total por período, antes (datas como gravadas):');
  printTotals(periods, before);
  console.log(`Períodos apagados: ${plan.deleteIds.length}`);
  for (const id of plan.deleteIds) console.log(`  ${describe(id)}`);
  console.log(`Conflitos: ${plan.conflicts.length}`);
  for (const { id, reason } of plan.conflicts) console.log(`  ${reason} · ${describe(id)}`);
  if (!plan.openId) return;

  const { moved, detached } = result.notifications;
  console.log(
    `Notificações dos apagados: ${moved} mudam de período, ${detached} ficam sem período`
  );
  console.log(`Períodos vazios criados em buracos: ${plan.fills.length}`);
  for (const { startDate, endDate } of plan.fills) {
    console.log(`  ${rangeOf({ startDate, endDate: lastDayOf(endDate) })}`);
  }
  console.log(`Fins que passam a ser exclusivos: ${plan.endUpdates.length}`);
  console.log('Total por período, depois (datas como o app exibe):');
  const shown = periodsAfter.map((period) => ({ ...period, endDate: lastDayOf(period.endDate) }));
  printTotals(shown, after);
  const open = shown.find((period) => period.id === plan.openId)!;
  console.log(`Período aberto: ${rangeOf(open)} (fim previsto)`);
}

async function main() {
  const args = process.argv.slice(2);
  const { email, confirm } = parseArgs(args);

  console.log(`Banco: ${describeTarget()}`);
  if (confirm) assertExpectedHost(process.env.DATABASE_URL || '', readExpectedHost(args));
  const result = await openCurrentPeriod(email, { confirm });
  printResult(result);

  const { openId, conflicts } = result.plan;
  if (!openId) {
    process.exitCode = 1;
    if (conflicts.length > 0) {
      console.log('Há conflitos: nada foi alterado. Resolva os períodos listados e rode de novo.');
    } else {
      console.log('Nenhum período contém hoje: abra o app para criá-lo e rode de novo.');
    }
    return;
  }
  if (confirm) console.log('Gravado.');
  else console.log('Nada foi alterado. Rode com --confirm para gravar de fato.');
}

// Importar o módulo (testes) não pode executar o script.
if (require.main === module) {
  main()
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(() => disconnectDB());
}
