import { CSV_FORMULA_TRIGGERS, CSV_LINE_BREAK, CSV_SEPARATOR } from './csv.constants';

// Só para texto livre (título, descrição, nomes). Valores numéricos como "-12,50" ficam de fora:
// o apóstrofo os transformaria em texto na planilha.
export const neutralizeFormula = (value: string): string => {
  if (CSV_FORMULA_TRIGGERS.some((trigger) => value.startsWith(trigger))) return `'${value}`;
  return value;
};

export const buildCsv = (rows: string[][]): string =>
  rows
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(CSV_SEPARATOR))
    .join(CSV_LINE_BREAK);
