import { AVERAGE_SIZE, HISTORY_SIZE } from '../overview.constants';

// `ids` do mais antigo ao mais novo, nas duas funções.
export const insightsWindow = (ids: string[], selectedId: string): string[] => {
  const latest = ids.slice(-HISTORY_SIZE);
  if (latest.includes(selectedId)) return latest;
  return ids.slice(0, ids.indexOf(selectedId) + 1).slice(-HISTORY_SIZE);
};

export const averagePeriods = (
  ids: string[],
  selectedId: string,
  comparable: Set<string>
): string[] =>
  ids
    .slice(0, ids.indexOf(selectedId))
    .filter((id) => comparable.has(id))
    .slice(-AVERAGE_SIZE);
