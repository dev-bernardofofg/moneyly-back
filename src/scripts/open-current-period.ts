/**
 * Monta a linha do tempo de períodos de UM usuário e abre o período que contém hoje.
 *
 * Uso: pnpm db:open-periods <email> [--confirm]
 * Os períodos encadeados até o aberto passam a ter endDate exclusivo; o aberto ganha a data prevista
 * (expected_end). Período fora da cadeia sem transação e sem fatura informada é apagado; com
 * movimento é conflito, e nada é gravado. O periodId dos lançamentos não muda.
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
  spMidnightPlusDays,
  spParts,
} from '@core/helpers/dates';
import { db, disconnectDB } from '@infra/db';
import { accounts, cardOpenBills, financialPeriods, transactions, users } from '@infra/db/schema';
import { closingDateOf } from '@modules/account/helpers/billing-date';
import type { PeriodRange } from '@modules/financial-period/financial-period.types';
import { containing, lastDayOf } from '@modules/financial-period/helpers/timeline';
import type {
  DbTransaction,
  LoadedTimeline,
  OpenPeriodsOptions,
  OpenPeriodsResult,
  PeriodTotal,
  ScriptArgs,
  TimelineActivity,
  TimelineConflict,
  TimelinePeriod,
  TimelinePlan,
} from './open-current-period.types';

const USAGE = 'Uso: pnpm db:open-periods <email> [--confirm]';

/** Primeiro dia fora do período. O gravado é o último dia dele, salvo quando já é o seguinte. */
export function exclusiveEndOf({ startDate, endDate }: PeriodRange): Date {
  const start = spParts(startDate);
  const end = spParts(endDate);
  if (start.day === end.day) return endDate;
  // 31 a 31 (ou 30 a 30): o mês curto corta um dos lados, e o limite continua sendo o seguinte.
  if (start.day > end.day && end.day === lastDayOfMonth(end.year, end.month)) return endDate;
  if (start.day < end.day && start.day === lastDayOfMonth(start.year, start.month)) return endDate;
  return spMidnightPlusDays(end.year, end.month, end.day, 1);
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

function planFrom(
  open: TimelinePeriod,
  periods: TimelinePeriod[],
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

  // A fatura informada que já cabe num período mantido não segura outro por cima dele.
  const looseBills = activity.billDates.filter((date) => !containing(kept, date));
  const deleteIds: string[] = [];
  const conflicts: TimelineConflict[] = [];
  for (const period of periods) {
    if (kept.includes(period)) continue;
    const busy =
      withTransactions.has(period.id) || looseBills.some((date) => containing([period], date));
    if (!busy) deleteIds.push(period.id);
    else if (kept.some((other) => overlaps(other, period)))
      conflicts.push({ id: period.id, reason: 'overlap' });
    else conflicts.push({ id: period.id, reason: 'gap' });
  }

  return {
    openId: open.id,
    expectedEnd: open.endDate,
    deleteIds,
    conflicts,
    endUpdates: kept
      .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
      .map(({ id, endDate }) => ({ id, endDate })),
  };
}

export function planTimeline(
  periods: TimelinePeriod[],
  activity: TimelineActivity,
  today: Date
): TimelinePlan {
  // Já migrado: somar um dia a um fim que já é exclusivo corromperia a linha do tempo.
  if (periods.some((period) => period.expectedEnd)) {
    throw new Error('Abortado: o usuário já tem período aberto. Nada foi alterado.');
  }

  const stored = new Map(periods.map((period) => [period.id, period.endDate.getTime()]));
  const normalized: TimelinePeriod[] = periods.map((period) => ({
    ...period,
    endDate: exclusiveEndOf(period),
  }));
  const hasTransactions = ({ id }: TimelinePeriod) =>
    Number(activity.transactionPeriodIds.includes(id));

  // Mais de um pode conter hoje: menos conflitos, depois o que tem transação, depois o mais novo.
  const [best] = normalized
    .filter((period) => containing([period], today))
    .map((open) => ({ open, plan: planFrom(open, normalized, activity) }))
    .sort(
      (a, b) =>
        a.plan.conflicts.length - b.plan.conflicts.length ||
        hasTransactions(b.open) - hasTransactions(a.open) ||
        b.open.startDate.getTime() - a.open.startDate.getTime()
    );

  const nothing: TimelinePlan = {
    openId: null,
    expectedEnd: null,
    deleteIds: [],
    conflicts: [],
    endUpdates: [],
  };
  if (!best) return nothing;
  if (best.plan.conflicts.length > 0) {
    nothing.conflicts = best.plan.conflicts;
    return nothing;
  }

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

async function loadTimeline(tx: DbTransaction, email: string): Promise<LoadedTimeline> {
  const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!user) throw new Error(`Usuário não encontrado: ${email}`);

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
    activity: {
      transactionPeriodIds: used.flatMap(({ periodId }) => (periodId ? [periodId] : [])),
      billDates: bills.map(({ dueDate, closingDay, dueDay }) => {
        if (!closingDay || !dueDay) return dueDate;
        return closingDateOf(dueDate, closingDay, dueDay);
      }),
    },
  };
}

async function applyPlan(tx: DbTransaction, userId: string, plan: TimelinePlan): Promise<void> {
  const { openId, expectedEnd, deleteIds, endUpdates } = plan;
  if (!openId || !expectedEnd) return;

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
          )
        )
      )
      .returning({ id: financialPeriods.id });
    if (deleted.length !== deleteIds.length) {
      throw new Error('Abortado: um período a apagar recebeu lançamento. Rode de novo.');
    }
  }

  for (const { id, endDate } of endUpdates) {
    await tx
      .update(financialPeriods)
      .set({ endDate, updatedAt: sql`now()` })
      .where(and(eq(financialPeriods.userId, userId), eq(financialPeriods.id, id)));
  }

  // Trocar os dias desativa períodos: o aberto precisa aparecer na lista.
  await tx
    .update(financialPeriods)
    .set({ expectedEnd, isActive: true, updatedAt: sql`now()` })
    .where(and(eq(financialPeriods.userId, userId), eq(financialPeriods.id, openId)));
}

async function migrate(tx: DbTransaction, email: string): Promise<OpenPeriodsResult> {
  const { userId, periods, activity } = await loadTimeline(tx, email);
  const plan = planTimeline(periods, activity, parseTransactionDate());
  const before = await loadTotals(tx, userId);
  await applyPlan(tx, userId, plan);
  const after = await loadTotals(tx, userId);
  if (!sameTotals(before, after)) {
    throw new Error('Abortado: os totais por período mudariam. Nada foi alterado.');
  }
  const periodsAfter = await loadPeriods(tx, userId);
  return { periods, periodsAfter, plan, before, after };
}

export async function openCurrentPeriod(
  email: string,
  { confirm }: OpenPeriodsOptions
): Promise<OpenPeriodsResult> {
  const holder: { result?: OpenPeriodsResult } = {};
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
  const rest = args.filter((arg) => arg !== '--confirm');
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

function printResult({ periods, periodsAfter, plan, before, after }: OpenPeriodsResult): void {
  const byId = new Map(periods.map((period) => [period.id, period]));
  const describe = (id: string) => `${rangeOf(byId.get(id)!)} (${id})`;

  console.log('Total por período, antes (datas como gravadas):');
  printTotals(periods, before);
  console.log(`Períodos apagados: ${plan.deleteIds.length}`);
  for (const id of plan.deleteIds) console.log(`  ${describe(id)}`);
  console.log(`Conflitos: ${plan.conflicts.length}`);
  for (const { id, reason } of plan.conflicts) console.log(`  ${reason} · ${describe(id)}`);
  if (!plan.openId) return;

  console.log(`Fins que passam a ser exclusivos: ${plan.endUpdates.length}`);
  console.log('Total por período, depois (datas como o app exibe):');
  const shown = periodsAfter.map((period) => ({ ...period, endDate: lastDayOf(period.endDate) }));
  printTotals(shown, after);
  const open = shown.find((period) => period.id === plan.openId)!;
  console.log(`Período aberto: ${rangeOf(open)} (fim previsto)`);
}

async function main() {
  const { email, confirm } = parseArgs(process.argv.slice(2));

  console.log(`Banco: ${describeTarget()}`);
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
