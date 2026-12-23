import type { CompareSignal, InsightCategory } from '../overview.types';

const STABLE_THRESHOLD = 10; // |deltaPct| < 10% = stable
const MIN_AVG_FOR_HIGHLIGHT = 100; // centavos

export function signalOf(deltaPct: number | null): CompareSignal {
  if (deltaPct === null) return 'stable';
  if (Math.abs(deltaPct) < STABLE_THRESHOLD) return 'stable';
  return deltaPct > 0 ? 'up' : 'down';
}

export function deltaOf(current: number, average: number): number | null {
  if (average === 0) return null;
  return Number((((current - average) / average) * 100).toFixed(1));
}

function absoluteDelta(deltaPct: number | null): number {
  if (deltaPct === null) return 0;
  return Math.abs(deltaPct);
}

function messageFor(name: string, current: number, deltaPct: number | null): string {
  if (deltaPct === null) {
    return current > 0 ? `Novo gasto em ${name}` : `Sem gasto em ${name}`;
  }
  if (Math.abs(deltaPct) < STABLE_THRESHOLD) {
    return `${name} estável vs sua média`;
  }
  const dir = deltaPct > 0 ? 'acima da' : 'abaixo da';
  return `${name} ${Math.abs(deltaPct)}% ${dir} sua média`;
}

export function topHighlightOf(categories: InsightCategory[]): string | null {
  const [top] = categories
    .filter(
      (c) =>
        c.deltaPct !== null &&
        Math.abs(c.deltaPct) >= STABLE_THRESHOLD &&
        c.averageAmount !== null &&
        c.averageAmount >= MIN_AVG_FOR_HIGHLIGHT
    )
    .sort((a, b) => absoluteDelta(b.deltaPct) - absoluteDelta(a.deltaPct));
  if (!top) return null;
  return messageFor(top.name, top.amount, top.deltaPct);
}
