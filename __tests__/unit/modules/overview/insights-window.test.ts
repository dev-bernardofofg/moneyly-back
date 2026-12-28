import { averagePeriods, insightsWindow } from '@modules/overview/helpers/insights-window';

const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];

describe('insightsWindow', () => {
  it.each(['p8', 'p4', 'p3'])('keeps the last 6 periods while %s is among them', (selected) => {
    expect(insightsWindow(ids, selected)).toEqual(['p3', 'p4', 'p5', 'p6', 'p7', 'p8']);
  });

  it('ends at a selected period older than the last 6', () => {
    expect(insightsWindow(ids, 'p2')).toEqual(['p1', 'p2']);
  });

  it('returns every period when there are fewer than 6', () => {
    expect(insightsWindow(['p1', 'p2', 'p3'], 'p2')).toEqual(['p1', 'p2', 'p3']);
  });
});

describe('averagePeriods', () => {
  const all = new Set(ids);

  it('takes up to 5 periods before the selected one', () => {
    expect(averagePeriods(ids, 'p8', all)).toEqual(['p3', 'p4', 'p5', 'p6', 'p7']);
    expect(averagePeriods(ids, 'p3', all)).toEqual(['p1', 'p2']);
  });

  it('leaves out the periods that cannot be compared', () => {
    const comparable = new Set(ids.filter((id) => id !== 'p1'));

    expect(averagePeriods(ids, 'p3', comparable)).toEqual(['p2']);
  });

  it('counts the 5 after leaving those periods out', () => {
    const comparable = new Set(ids.filter((id) => id !== 'p5'));

    expect(averagePeriods(ids, 'p8', comparable)).toEqual(['p2', 'p3', 'p4', 'p6', 'p7']);
  });
});
