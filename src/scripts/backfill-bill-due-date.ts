/**
 * Preenche o vencimento da fatura (bill_due_date) das compras de cartão de UM usuário.
 * A fatura sai do período gravado na linha, nunca da data da compra.
 *
 * Uso: pnpm db:backfill-bill-due <email> [--confirm]
 * Sem --confirm a gravação roda e é desfeita: mostra os totais e as linhas sem solução.
 * Faça backup antes de confirmar.
 *
 * ATENÇÃO: rodar só antes da fase 4. Depois dela o periodId do cartão é o período do fechamento:
 * rodar este modo de novo corromperia bill_due_date, então ele se recusa a rodar quando acha
 * compra já movida. Opção desconhecida (ex.: --periods, --revert) só mostra o uso.
 */
import { and, eq, inArray, isNotNull, TransactionRollbackError } from 'drizzle-orm';
import { formatBrazilianDate, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import { db, disconnectDB } from '@infra/db';
import { accounts, financialPeriods, transactions, users } from '@infra/db/schema';
import { closingDateOf, dueDateInPeriod } from '@modules/account/helpers/billing-date';
import { DEFAULT_FINANCIAL_DAY_START } from '@modules/financial-period/financial-period.constants';
import { isInPeriod } from '@modules/financial-period/helpers/financial-period';
import type {
  BackfillCard,
  BackfillOptions,
  BackfillPlan,
  BackfillResult,
  BackfillRow,
  BackfillSourceRow,
  BackfillUpdate,
  BillSummary,
  DbTransaction,
  DueGroup,
  RewrittenRow,
  ScriptArgs,
} from './backfill-bill-due-date.types';

// Fim de semana empurra o vencimento do PDF em até esses dias.
const MAX_PUSHED_DAYS = 3;
const MONTH_LENGTHS = [28, 29, 30, 31];
const USAGE = 'Uso: pnpm db:backfill-bill-due <email> [--confirm]';
const FLAGS = ['--confirm'];

// Para no segundo: já basta para a fatura ser ambígua.
function duesInPeriod(dueDay: number, start: Date, end: Date): Date[] {
  // Início e fim no mesmo dia (ex.: 5 a 5): o último dia já é do período seguinte.
  const endsOnNextStart = spParts(start).day === spParts(end).day;
  const dues: Date[] = [];
  let due = dueDateInPeriod(dueDay, start, end);
  while (due && dues.length < 2) {
    if (endsOnNextStart && due.getTime() === end.getTime()) break;
    dues.push(due);
    const { year, month, day } = spParts(due);
    due = dueDateInPeriod(dueDay, spMidnightPlusDays(year, month, day, 1), end);
  }
  return dues;
}

export function resolveBackfill(rows: BackfillRow[], cards: BackfillCard[]): BackfillPlan {
  const dueDays = new Map<string, number>();
  for (const { id, closingDay, dueDay } of cards) {
    if (closingDay && dueDay) dueDays.set(id, dueDay);
  }

  const plan: BackfillPlan = { updates: [], unresolved: [] };
  for (const { id, accountId, startDate, endDate } of rows) {
    const dueDay = dueDays.get(accountId);
    if (!dueDay) continue;
    let dues: Date[] = [];
    if (startDate && endDate) dues = duesInPeriod(dueDay, startDate, endDate);
    const [due, extra] = dues;
    if (!due) plan.unresolved.push({ id, reason: 'no-due' });
    else if (extra) plan.unresolved.push({ id, reason: 'two-dues' });
    else plan.updates.push({ id, billDueDate: due });
  }
  return plan;
}

/** Total por cartão e vencimento: despesas menos estornos, como nas telas de fatura. */
export function summarizeBills(
  rows: BackfillSourceRow[],
  updates: BackfillUpdate[]
): BillSummary[] {
  const dueById = new Map(updates.map(({ id, billDueDate }) => [id, billDueDate]));
  const bills = new Map<string, BillSummary>();
  for (const { id, accountId, type, amount } of rows) {
    const billDueDate = dueById.get(id);
    if (!billDueDate) continue;
    const key = `${accountId}:${billDueDate.getTime()}`;
    let bill = bills.get(key);
    if (!bill) {
      bill = { accountId, billDueDate, total: 0, count: 0 };
      bills.set(key, bill);
    }
    if (type === 'expense') bill.total += amount;
    else bill.total -= amount;
    bill.count += 1;
  }
  return [...bills.values()].sort(
    (a, b) =>
      a.accountId.localeCompare(b.accountId) || a.billDueDate.getTime() - b.billDueDate.getTime()
  );
}

/** Linhas que já tinham vencimento e vão trocar de fatura. */
export function findRewritten(
  rows: BackfillSourceRow[],
  updates: BackfillUpdate[]
): RewrittenRow[] {
  const dueById = new Map(updates.map(({ id, billDueDate }) => [id, billDueDate]));
  const rewritten: RewrittenRow[] = [];
  for (const { id, billDueDate: previous } of rows) {
    const billDueDate = dueById.get(id);
    if (!previous || !billDueDate || previous.getTime() === billDueDate.getTime()) continue;
    rewritten.push({ id, previous, billDueDate });
  }
  return rewritten;
}

/** Vencimento tão perto da virada que a data empurrada do PDF cai no período seguinte. */
export function isDueNearPeriodStart(dueDay: number, startDay: number): boolean {
  return MONTH_LENGTHS.some((length) => {
    let gap = Math.min(startDay, length) - Math.min(dueDay, length);
    if (gap < 0) gap += length;
    return gap >= 1 && gap <= MAX_PUSHED_DAYS;
  });
}

function cardsWithDays(cards: BackfillCard[]) {
  const days = new Map<string, { closingDay: number; dueDay: number }>();
  for (const { id, closingDay, dueDay } of cards) {
    if (closingDay && dueDay) days.set(id, { closingDay, dueDay });
  }
  return days;
}

/**
 * Linhas no período do fechamento e fora do período do vencimento: a mudança de período já passou
 * por elas.
 */
export function findMovedToClosing(rows: BackfillSourceRow[], cards: BackfillCard[]): string[] {
  const byId = cardsWithDays(cards);
  const moved: string[] = [];
  for (const { id, accountId, startDate, endDate, billDueDate } of rows) {
    const card = byId.get(accountId);
    if (!card || !billDueDate || !startDate || !endDate) continue;
    const period = { startDate, endDate };
    const closing = closingDateOf(billDueDate, card.closingDay, card.dueDay);
    if (isInPeriod(period, closing) && !isInPeriod(period, billDueDate)) moved.push(id);
  }
  return moved;
}

async function backfill(tx: DbTransaction, email: string): Promise<BackfillResult> {
  const [user] = await tx
    .select({ id: users.id, financialDayStart: users.financialDayStart })
    .from(users)
    .where(eq(users.email, email));
  if (!user) throw new Error(`Usuário não encontrado: ${email}`);

  // Cartão arquivado entra: as compras antigas dele também têm fatura.
  const cards = await tx
    .select({
      id: accounts.id,
      name: accounts.name,
      closingDay: accounts.closingDay,
      dueDay: accounts.dueDay,
    })
    .from(accounts)
    .where(
      and(
        eq(accounts.userId, user.id),
        eq(accounts.type, 'credit_card'),
        isNotNull(accounts.closingDay),
        isNotNull(accounts.dueDay)
      )
    );

  const rows = await tx
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      startDate: financialPeriods.startDate,
      endDate: financialPeriods.endDate,
      type: transactions.type,
      title: transactions.title,
      amount: transactions.amount,
      date: transactions.date,
      billDueDate: transactions.billDueDate,
    })
    .from(transactions)
    .leftJoin(financialPeriods, eq(transactions.periodId, financialPeriods.id))
    .where(
      and(
        eq(transactions.userId, user.id),
        inArray(
          transactions.accountId,
          cards.map((card) => card.id)
        )
      )
    );

  const moved = findMovedToClosing(rows, cards);
  if (moved.length > 0) {
    throw new Error(
      `Abortado: ${moved.length} compras de cartão já contam no período do fechamento, então o período não diz mais a fatura. Nada foi alterado.\n${moved.join('\n')}`
    );
  }

  const plan = resolveBackfill(rows, cards);
  const groups = new Map<number, DueGroup>();
  for (const { id, billDueDate } of plan.updates) {
    let group = groups.get(billDueDate.getTime());
    if (!group) {
      group = { billDueDate, ids: [] };
      groups.set(billDueDate.getTime(), group);
    }
    group.ids.push(id);
  }
  for (const { billDueDate, ids } of groups.values()) {
    await tx
      .update(transactions)
      .set({ billDueDate })
      .where(and(eq(transactions.userId, user.id), inArray(transactions.id, ids)));
  }

  let startDay = DEFAULT_FINANCIAL_DAY_START;
  if (user.financialDayStart) startDay = user.financialDayStart;

  return { cards, rows, plan, startDay };
}

export async function backfillBillDueDate(
  email: string,
  options: BackfillOptions
): Promise<BackfillResult> {
  const holder: { result?: BackfillResult } = {};
  try {
    await db.transaction(async (tx) => {
      holder.result = await backfill(tx, email);
      // Simulação: desfaz tudo e só devolve os números.
      if (!options.confirm) tx.rollback();
    });
  } catch (error) {
    if (!(error instanceof TransactionRollbackError) || holder.result === undefined) throw error;
  }
  return holder.result!;
}

function describeTarget(): string {
  let databaseUrl = '';
  if (process.env.DATABASE_URL != null) databaseUrl = process.env.DATABASE_URL;
  const url = new URL(databaseUrl);
  return `${url.host}${url.pathname}`;
}

const money = (cents: number) => (cents / 100).toFixed(2);

function printResult({ cards, rows, plan, startDay }: BackfillResult): void {
  const cardNames = new Map(cards.map(({ id, name }) => [id, name]));
  const rowsById = new Map(rows.map((row) => [row.id, row]));
  const describeRow = (id: string) => {
    const { accountId, title, type, amount, date } = rowsById.get(id)!;
    return `${id} · ${cardNames.get(accountId)} · ${formatBrazilianDate(date)} · ${title} · ${type} ${money(amount)}`;
  };

  console.log('Faturas (despesas menos estornos):');
  for (const { accountId, billDueDate, total, count } of summarizeBills(rows, plan.updates)) {
    console.log(
      `  ${cardNames.get(accountId)} · vence ${formatBrazilianDate(billDueDate)} · ${count} linhas · ${money(total)}`
    );
  }

  const rewritten = findRewritten(rows, plan.updates);
  console.log(`Linhas que trocam de fatura: ${rewritten.length}`);
  for (const { id, previous, billDueDate } of rewritten) {
    console.log(
      `  ${describeRow(id)} · ${formatBrazilianDate(previous)} -> ${formatBrazilianDate(billDueDate)}`
    );
  }

  console.log(`Linhas sem solução (não são gravadas): ${plan.unresolved.length}`);
  for (const { id, reason } of plan.unresolved) {
    const { billDueDate } = rowsById.get(id)!;
    let current = 'vazio';
    if (billDueDate) current = formatBrazilianDate(billDueDate);
    console.log(`  ${reason} · ${describeRow(id)} · atual: ${current}`);
  }

  for (const { name, dueDay } of cards) {
    if (!dueDay || !isDueNearPeriodStart(dueDay, startDay)) continue;
    console.log(
      `ATENÇÃO: ${name} vence dia ${dueDay}, até ${MAX_PUSHED_DAYS} dias antes do início do seu período (dia ${startDay}). ` +
        'Fatura importada em PDF com o vencimento empurrado pelo fim de semana pode ser gravada no mês seguinte, ' +
        'e linhas que estavam vazias não aparecem em "Linhas que trocam de fatura". ' +
        'Compare os totais deste cartão com as faturas do banco antes de usar --confirm.'
    );
  }
}

// Opção digitada errada (ou de outra fase, como --periods e --revert) não pode cair no modo de
// preencher a fatura.
export function parseArgs(args: string[]): ScriptArgs {
  const email = args.find((arg) => !arg.startsWith('--'));
  const unknown = args.some((arg) => arg.startsWith('--') && !FLAGS.includes(arg));
  if (!email || unknown) throw new Error(USAGE);
  return { email, confirm: args.includes('--confirm') };
}

async function main() {
  const { email, confirm } = parseArgs(process.argv.slice(2));

  console.log(`Banco: ${describeTarget()}`);
  const result = await backfillBillDueDate(email, { confirm });
  printResult(result);
  console.log(
    confirm
      ? `${result.plan.updates.length} linhas gravadas.`
      : 'Nada foi alterado. Rode com --confirm para gravar de fato.'
  );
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
