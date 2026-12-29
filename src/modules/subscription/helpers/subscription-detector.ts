import { DAY_MS } from '@core/helpers/dates.constants';
import { spMidnightOf, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import type { TransactionWithCategory } from '@modules/transaction';
import { INSTALLMENT_MARK } from '@modules/transaction';
import {
  AMOUNT_TOLERANCE,
  DAYS_PER_WEEK,
  INTERVAL_TOLERANCE,
  MIN_OCCURRENCES,
} from '../subscription.constants';
import type {
  SubscriptionCadence,
  SubscriptionCandidate,
  TitledRecurrence,
} from '../subscription.types';

/** Normaliza título: lowercase, sem acento, sem sufixo numérico (ex "Spotify 03/12"). */
export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\d/\-.]+\s*$/g, '')
    .trim();
}

function classifyCadence(avgDays: number): SubscriptionCadence | null {
  if (avgDays >= 5 && avgDays <= 9) return 'weekly';
  if (avgDays >= 25 && avgDays <= 35) return 'monthly';
  if (avgDays >= 350 && avgDays <= 380) return 'yearly';
  return null;
}

function monthlyFactor(cadence: SubscriptionCadence): number {
  if (cadence === 'weekly') return 4.3333;
  if (cadence === 'yearly') return 1 / 12;
  return 1;
}

// Dia do calendário de São Paulo, sem estourar o mês: 31/03 + 1 mês é 30/04, não 01/05.
export function addCadence(date: Date, cadence: SubscriptionCadence, ahead = 1): Date {
  const { year, month, day } = spParts(date);
  if (cadence === 'weekly') return spMidnightPlusDays(year, month, day, ahead * DAYS_PER_WEEK);
  if (cadence === 'monthly') return spMidnightOf(year, month + ahead, day);
  return spMidnightOf(year + ahead, month, day);
}

// Mesmo título com valores de faixas diferentes (Prime de R$ 19,90 e uma compra avulsa de R$ 150)
// são cobranças diferentes: cada faixa é avaliada sozinha.
export function splitByAmountBand<T extends TransactionWithCategory>(
  items: T[],
  tolerance: number
): T[][] {
  const sorted = [...items].sort((a, b) => Number(a.amount) - Number(b.amount));
  const bands: T[][] = [];
  let anchor = 0;
  for (const item of sorted) {
    const amount = Number(item.amount);
    const current = bands[bands.length - 1];
    if (current && amount <= anchor * (1 + tolerance)) {
      current.push(item);
      continue;
    }
    bands.push([item]);
    anchor = amount;
  }
  return bands;
}

// Linha igual à recorrência pode seguir sem vínculo: importada antes dela ou fora da tolerância.
export function excludeActiveRecurring(
  candidates: SubscriptionCandidate[],
  activeRecurring: TitledRecurrence[]
): SubscriptionCandidate[] {
  const titles = new Set(activeRecurring.map(({ title }) => normalizeTitle(title)));
  return candidates.filter(({ title }) => !titles.has(normalizeTitle(title)));
}

/**
 * Heurística pura: detecta grupos de despesas recorrentes não modeladas
 * como recurring_transactions. Testável sem DB.
 */
export function groupSubscriptionCandidates(
  transactions: TransactionWithCategory[]
): SubscriptionCandidate[] {
  // Parcela de compra não é assinatura: converter geraria uma despesa sem fim somada às parcelas.
  const expenses = transactions.filter(
    (t) => t.type === 'expense' && !t.recurringTransactionId && !INSTALLMENT_MARK.test(t.title)
  );

  const groups = new Map<string, TransactionWithCategory[]>();
  for (const tx of expenses) {
    const key = normalizeTitle(tx.title);
    if (!key) continue;
    let arr = groups.get(key);
    if (!arr) arr = [];
    arr.push(tx);
    groups.set(key, arr);
  }

  const candidates: SubscriptionCandidate[] = [];

  const bands = [...groups.values()].flatMap((group) => splitByAmountBand(group, AMOUNT_TOLERANCE));
  for (const items of bands) {
    if (items.length < MIN_OCCURRENCES) continue;

    const amounts = items.map((i) => Number(i.amount));
    const avgAmount = amounts.reduce((s, a) => s + a, 0) / amounts.length;
    if (avgAmount <= 0) continue;

    // Consistência de valor: todos dentro de ±tolerância da média
    const amountConsistent = amounts.every(
      (a) => Math.abs(a - avgAmount) <= avgAmount * AMOUNT_TOLERANCE
    );
    if (!amountConsistent) continue;

    const sorted = items.map((i) => new Date(i.date)).sort((a, b) => a.getTime() - b.getTime());

    const intervals: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      intervals.push((sorted[i]!.getTime() - sorted[i - 1]!.getTime()) / DAY_MS);
    }
    const avgInterval = intervals.reduce((s, v) => s + v, 0) / intervals.length;

    const cadence = classifyCadence(avgInterval);
    if (!cadence) continue;

    // Intervalos consistentes (desvio máx 35% da média)
    const intervalConsistent = intervals.every(
      (v) => Math.abs(v - avgInterval) <= avgInterval * INTERVAL_TOLERANCE
    );
    if (!intervalConsistent) continue;

    const first = sorted[0]!;
    const last = sorted[sorted.length - 1]!;
    const sample = items[0]!;

    candidates.push({
      title: sample.title,
      categoryId: sample.category.id,
      categoryName: sample.category.name,
      averageAmount: Math.round(avgAmount),
      occurrences: items.length,
      cadence,
      firstDate: first.toISOString(),
      lastDate: last.toISOString(),
      nextEstimatedDate: addCadence(last, cadence).toISOString(),
      monthlyCost: Math.round(avgAmount * monthlyFactor(cadence)),
    });
  }

  return candidates.sort((a, b) => b.monthlyCost - a.monthlyCost);
}
