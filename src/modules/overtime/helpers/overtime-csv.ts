import { formatCents } from '@core/helpers/amount';
import { buildCsv, neutralizeFormula } from '@core/helpers/csv';
import { formatBrazilianDate, formatBrazilianTime } from '@core/helpers/dates';
import type { OvertimeFilters } from '../overtime.types';
import type { OvertimeWithCompany } from '../repositories/IOvertimeRepository';
import { formatHoursDecimal, formatHoursLong, overtimeTotals, periodLabel } from './export-totals';

export const buildOvertimeCsv = (
  records: OvertimeWithCompany[],
  { month, year }: OvertimeFilters
): string => {
  const headers = ['Empresa', 'Data', 'Início', 'Fim', 'Horas', 'Valor (R$)', 'Descrição'];
  const rows = records.map((r) => [
    neutralizeFormula(r.company.name),
    formatBrazilianDate(r.startTime),
    formatBrazilianTime(r.startTime),
    formatBrazilianTime(r.endTime),
    formatHoursDecimal(Number(r.hoursWorked)),
    formatCents(r.amount),
    r.description === null ? '' : neutralizeFormula(r.description),
  ]);

  // Resumo depois de uma linha em branco: a tabela continua somável na planilha.
  const totals = overtimeTotals(records);
  const summary: string[][] = [
    [],
    ['Resumo', periodLabel(month, year)],
    ['Registros', String(records.length)],
    ['Total de horas', formatHoursDecimal(totals.hours), formatHoursLong(totals.hours)],
    ['Valor total (R$)', formatCents(totals.amount)],
  ];
  if (totals.byCompany.length > 1) {
    summary.push([], ['Por empresa', 'Horas', 'Valor (R$)']);
    for (const company of totals.byCompany) {
      summary.push([
        neutralizeFormula(company.name),
        formatHoursDecimal(company.hours),
        formatCents(company.amount),
      ]);
    }
  }

  return buildCsv([headers, ...rows, ...summary]);
};
