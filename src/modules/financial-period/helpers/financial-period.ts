import { formatInTimeZone } from 'date-fns-tz';
import { ptBR } from 'date-fns/locale';
import { spMidnightOf, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import { SAO_PAULO_TIMEZONE } from '@core/helpers/dates.constants';
import { LEGACY_BOUNDARY_SCAN_DAYS } from '../financial-period.constants';
import type {
  FinancialPeriod,
  PeriodDays,
  PeriodState,
  StatedPeriod,
} from '../financial-period.types';
import { isOverdue, lastDayOf } from './timeline';

/**
 * Período financeiro que CONTÉM a data de referência, no calendário SP.
 * Limites são instantes canônicos (meia-noite SP dos dias de início/fim) —
 * mesma identidade usada nas linhas persistidas de financial_periods.
 *
 * @param referenceDate Instante real (default: agora). Os campos SP são
 *   extraídos internamente — NÃO passar wall-clock deslocado.
 */
export function getCurrentFinancialPeriod(
  financialDayStart: number,
  financialDayEnd: number,
  referenceDate: Date = new Date()
): FinancialPeriod {
  const { year, month, day } = spParts(referenceDate);

  let startDate: Date;
  let endDate: Date;

  // Se o dia atual é maior ou igual ao dia de início, o período começou neste mês
  if (day >= financialDayStart) {
    startDate = spMidnightOf(year, month, financialDayStart);

    // Se o dia de fim é menor ou igual ao dia de início, vai para o próximo mês
    if (financialDayEnd <= financialDayStart) {
      endDate = spMidnightOf(year, month + 1, financialDayEnd);
    } else {
      endDate = spMidnightOf(year, month, financialDayEnd);
    }
  } else {
    // Se o dia atual é menor que o dia de início, o período começou no mês anterior
    startDate = spMidnightOf(year, month - 1, financialDayStart);

    if (financialDayEnd <= financialDayStart) {
      endDate = spMidnightOf(year, month, financialDayEnd);
    } else {
      endDate = spMidnightOf(year, month - 1, financialDayEnd);
    }
  }

  return { startDate, endDate };
}

/** O dia é deste período pela regra da escrita, usando os dias que o próprio período guarda. */
export function isInPeriod({ startDate, endDate }: FinancialPeriod, date: Date): boolean {
  const period = getCurrentFinancialPeriod(spParts(startDate).day, spParts(endDate).day, date);
  return period.startDate.getTime() === startDate.getTime();
}

const ruleOf = ({ financialDayStart, financialDayEnd }: PeriodDays, date: Date) =>
  getCurrentFinancialPeriod(financialDayStart, financialDayEnd, date);

/** A regra antiga de gravação, com esses dias, produz exatamente este período. */
export function generatesPeriod(
  days: PeriodDays,
  { startDate, endDate }: FinancialPeriod
): boolean {
  const { year, month, day } = spParts(startDate);
  const rule = ruleOf(days, spMidnightPlusDays(year, month, day, 1));
  return (
    rule.startDate.getTime() === startDate.getTime() && rule.endDate.getTime() === endDate.getTime()
  );
}

/** Primeiro dia, do fim gravado em diante, que a regra antiga já gravava em outro período. */
export function legacyBoundaryOf(
  days: PeriodDays,
  { startDate, endDate }: FinancialPeriod
): Date | null {
  // 29 a 30 em fevereiro grava início e fim em 28, dia que é do período anterior.
  let from = endDate;
  if (endDate <= startDate) {
    const start = spParts(startDate);
    from = spMidnightPlusDays(start.year, start.month, start.day, 1);
  }
  const { year, month, day } = spParts(from);
  for (let offset = 0; offset <= LEGACY_BOUNDARY_SCAN_DAYS; offset++) {
    const date = spMidnightPlusDays(year, month, day, offset);
    if (ruleOf(days, date).startDate.getTime() !== startDate.getTime()) return date;
  }
  return null;
}

/**
 * Período financeiro de um mês específico (month 1-12) no calendário SP.
 */
export function getFinancialPeriodForMonth(
  financialDayStart: number,
  financialDayEnd: number,
  year: number,
  month: number // 1-12
): FinancialPeriod {
  const monthIndex = month - 1;

  if (financialDayEnd <= financialDayStart) {
    return {
      startDate: spMidnightOf(year, monthIndex, financialDayStart),
      endDate: spMidnightOf(year, monthIndex + 1, financialDayEnd),
    };
  }

  return {
    startDate: spMidnightOf(year, monthIndex, financialDayStart),
    endDate: spMidnightOf(year, monthIndex, financialDayEnd),
  };
}

/**
 * Períodos anteriores (índice 0 = atual), retrocedendo mês a mês no calendário SP.
 * Usa dia 15 como âncora de referência para não sofrer overflow de fim de mês.
 */
export function getPreviousFinancialPeriods(
  financialDayStart: number,
  financialDayEnd: number,
  numberOfPeriods: number = 6,
  referenceDate: Date = new Date()
): FinancialPeriod[] {
  const { year, month } = spParts(referenceDate);
  const currentPeriod = getCurrentFinancialPeriod(
    financialDayStart,
    financialDayEnd,
    referenceDate
  );

  const periods: FinancialPeriod[] = [currentPeriod];

  for (let i = 1; i < numberOfPeriods; i++) {
    const anchor = spMidnightOf(year, month - i, 15);
    periods.push(getCurrentFinancialPeriod(financialDayStart, financialDayEnd, anchor));
  }

  return periods;
}

/**
 * Label do período em português (ex.: "Julho 2026", "Julho - Agosto 2026").
 */
export function formatPeriodLabel(startDate: Date, endDate: Date): string {
  const startMonth = formatInTimeZone(startDate, SAO_PAULO_TIMEZONE, 'MMMM', {
    locale: ptBR,
  });
  const endMonth = formatInTimeZone(endDate, SAO_PAULO_TIMEZONE, 'MMMM', {
    locale: ptBR,
  });
  const startYear = Number(formatInTimeZone(startDate, SAO_PAULO_TIMEZONE, 'yyyy'));
  const endYear = Number(formatInTimeZone(endDate, SAO_PAULO_TIMEZONE, 'yyyy'));

  let label: string;
  if (startYear === endYear) {
    if (startMonth === endMonth) {
      label = `${startMonth} ${startYear}`;
    } else {
      label = `${startMonth} - ${endMonth} ${startYear}`;
    }
  } else {
    label = `${startMonth} ${startYear} - ${endMonth} ${endYear}`;
  }

  return label
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Label pelo último dia do período: o endDate já é o início do seguinte. */
export function periodLabelOf({ startDate, endDate }: FinancialPeriod): string {
  return formatPeriodLabel(startDate, lastDayOf(endDate));
}

export function periodStateOf(period: StatedPeriod, today: Date): PeriodState {
  const { id, startDate, endDate, expectedEnd } = period;
  return {
    id,
    startDate,
    endDate,
    label: periodLabelOf(period),
    isOpen: expectedEnd !== null,
    expectedEnd,
    isOverdue: isOverdue(expectedEnd, today),
  };
}
