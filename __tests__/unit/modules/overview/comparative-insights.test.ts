import { topHighlightOf } from '@modules/overview/helpers/comparative-insights';
import type { InsightCategory } from '@modules/overview/overview.types';

const category = (over: Partial<InsightCategory>): InsightCategory => ({
  categoryId: 'c1',
  name: 'Restaurante',
  amount: 140,
  averageAmount: 100,
  deltaPct: 40,
  signal: 'up',
  ...over,
});

describe('topHighlightOf', () => {
  it('describes the category that moved the most against its average', () => {
    const r = topHighlightOf([
      category({ categoryId: 'c1', name: 'Mercado', deltaPct: 15, averageAmount: 500 }),
      category({ categoryId: 'c2', name: 'Restaurante', deltaPct: -40, averageAmount: 500 }),
    ]);

    expect(r).toBe('Restaurante 40% abaixo da sua média');
  });

  it('ignores variation under 10%', () => {
    expect(topHighlightOf([category({ deltaPct: 5, signal: 'stable' })])).toBeNull();
  });

  it('ignores categories without an average to compare', () => {
    expect(topHighlightOf([category({ deltaPct: null, averageAmount: null })])).toBeNull();
  });

  it('ignores categories whose average is too small to matter', () => {
    expect(topHighlightOf([category({ averageAmount: 50, deltaPct: 200 })])).toBeNull();
  });

  it('returns null without categories', () => {
    expect(topHighlightOf([])).toBeNull();
  });
});
