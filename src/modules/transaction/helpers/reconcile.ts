import { DAY_MS } from '@core/helpers/dates.constants';
import type {
  ReconcileBest,
  ReconcileCandidate,
  ReconcileMatch,
  ReconcileOptions,
  ReconcileRow,
} from '../transaction.types';

// Lançamento no app e na fatura/extrato raramente batem no dia: compensação, fuso, agendamento.
const DATE_WINDOW_MS = 3 * DAY_MS;
// Recorrência é estimativa (assinatura em dólar varia): aceita até 10% de diferença.
const RECURRING_TOLERANCE = 0.1;

/**
 * Casa linhas importadas com transações que já existem na conta. `samePeriod` (fatura em PDF):
 * a fatura define o período, então a data não precisa bater (parcela antiga, recorrência).
 * Cada transação casa com uma linha só; valor exato vence a tolerância, depois a data mais perto.
 */
export function reconcile(
  rows: ReconcileRow[],
  candidates: ReconcileCandidate[],
  { samePeriod = false, canMatch = () => true }: ReconcileOptions = {}
): Map<string, ReconcileMatch> {
  const matches = new Map<string, ReconcileMatch>();
  const used = new Set<string>();

  const score = (row: ReconcileRow, candidate: ReconcileCandidate) => {
    if (used.has(candidate.id) || candidate.type !== row.type) return null;
    if (!canMatch(row, candidate)) return null;
    const dateGap = Math.abs(candidate.date.getTime() - row.date.getTime());
    if (!samePeriod && dateGap > DATE_WINDOW_MS) return null;
    const amountGap = Math.abs(candidate.amount - row.amount);
    // Linha já importada tem valor real, mesmo ligada a uma recorrência (salário): só a
    // estimativa lançada pelo app aceita diferença.
    const isEstimate = candidate.recurringTransactionId && !candidate.externalId;
    const tolerance = isEstimate ? row.amount * RECURRING_TOLERANCE : 0;
    if (amountGap > tolerance) return null;
    return amountGap * DAY_MS * 100 + dateGap;
  };

  // Valor exato primeiro: evita que uma estimativa de recorrência roube a linha certa.
  // Calculado uma vez por linha: dentro do comparador do sort cresceria com linhas × candidatos × log.
  const hasExactAmount = new Map(
    rows.map((row) => [row, candidates.some((c) => c.amount === row.amount && canMatch(row, c))])
  );
  const ordered = [...rows].sort(
    (a, b) => Number(hasExactAmount.get(b)) - Number(hasExactAmount.get(a))
  );
  for (const row of ordered) {
    let best: ReconcileBest | null = null;
    for (const candidate of candidates) {
      const value = score(row, candidate);
      if (value !== null && (!best || value < best.score)) best = { candidate, score: value };
    }
    if (!best) continue;
    used.add(best.candidate.id);
    matches.set(row.externalId, {
      kind: best.candidate.externalId ? 'imported' : 'existing',
      transactionId: best.candidate.id,
    });
  }
  return matches;
}
