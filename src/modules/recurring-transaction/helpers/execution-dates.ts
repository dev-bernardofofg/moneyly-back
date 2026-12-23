import { spMidnightOf, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import type { RecurringFrequency } from '../recurring-transaction.types';

/**
 * Próxima execução a partir de `from`, no calendário SP. Retorna meia-noite SP.
 * monthly sem dayOfMonth: âncora = dia SP de `from`, clampado ao fim do mês
 * (31/jan → 28/fev; não pula mês). Para âncora fixa, persistir dayOfMonth.
 */
export function calculateNextExecution(
  frequency: RecurringFrequency,
  dayOfMonth?: number | null,
  dayOfWeek?: number | null,
  from: Date = new Date()
): Date {
  const { year, month, day, weekday } = spParts(from);

  switch (frequency) {
    case 'daily':
      return spMidnightPlusDays(year, month, day, 1);

    case 'weekly': {
      let target = weekday;
      if (dayOfWeek != null) target = dayOfWeek;
      const daysUntil = (target - weekday + 7) % 7 || 7;
      return spMidnightPlusDays(year, month, day, daysUntil);
    }

    case 'monthly': {
      let anchor = day;
      if (dayOfMonth != null) anchor = dayOfMonth;
      return spMidnightOf(year, month + 1, anchor);
    }

    case 'yearly': {
      // Âncora persistida: sem ela, 29/02 viraria 28/02 e nunca mais voltaria ao 29.
      let anchor = day;
      if (dayOfMonth != null) anchor = dayOfMonth;
      return spMidnightOf(year + 1, month, anchor);
    }
  }
}

/** Primeira execução futura a partir de agora (calendário SP). */
export function calculateFirstExecution(
  frequency: RecurringFrequency,
  dayOfMonth?: number | null,
  dayOfWeek?: number | null,
  startDate?: Date | null
): Date {
  let now = new Date();
  if (startDate != null && startDate.getTime() > now.getTime()) {
    // Início futuro: a primeira execução é a partir do início, não de hoje.
    if (frequency === 'yearly') return startDate;
    const start = spParts(startDate);
    now = spMidnightPlusDays(start.year, start.month, start.day, -1);
  }
  const { year, month, day } = spParts(now);

  switch (frequency) {
    case 'daily':
      return spMidnightPlusDays(year, month, day, 1);

    case 'weekly':
      return calculateNextExecution('weekly', null, dayOfWeek, now);

    case 'monthly': {
      if (dayOfMonth) {
        // Próximo dia D: neste mês se ainda não passou, senão no seguinte.
        const targetMonth = day >= dayOfMonth ? month + 1 : month;
        return spMidnightOf(year, targetMonth, dayOfMonth);
      }
      return calculateNextExecution('monthly', null, null, now);
    }

    case 'yearly': {
      let anchor = day;
      if (dayOfMonth != null) anchor = dayOfMonth;
      return spMidnightOf(year + 1, month, anchor);
    }
  }
}
