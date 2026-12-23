import { spMidnight, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { closingDateOf, statementDueOf } from '@modules/account/helpers/billing-date';

/**
 * Até onde a fatura em PDF cobre o cartão: ela fecha completa no dia anterior ao fechamento, e a
 * última compra pode ser bem antes disso. Nulo quando o cartão não tem os dias para calcular.
 */
export const billCoveredThrough = (
  account: Pick<Account, 'type' | 'closingDay' | 'dueDay'>,
  fileDueDate: Date
): Date | null => {
  const due = statementDueOf(account, fileDueDate);
  if (!due) return null;
  const { year, month, day } = spParts(closingDateOf(due, account.closingDay!, account.dueDay!));
  const lastDay = spMidnightPlusDays(year, month, day, -1);
  const today = spMidnight(new Date());
  if (lastDay > today) return today;
  return lastDay;
};
