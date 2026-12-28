import { daysBetween, spMidnight } from '@core/helpers/dates';
import { closingDateOf, duesClosingIn, statementDueOf } from '@modules/account';
import { lastDayOf } from '@modules/financial-period';
import type { PeriodRange } from '@modules/financial-period';
import { LATE_STATEMENT_DAYS, PARTIAL_START_DAYS } from '../overview.constants';
import type { ILateStatementInput, IStatementAccount } from '../overview.types';

export const isPartialStart = (startDate: Date, firstExpense: Date | null): boolean => {
  if (!firstExpense) return false;
  return daysBetween(startDate, firstExpense) > PARTIAL_START_DAYS;
};

// Vale a última fatura que fecha no período: período longo pode ter dois fechamentos.
const isCardBehind = (card: IStatementAccount, dataThrough: Date, period: PeriodRange) => {
  const due = duesClosingIn(card, period).at(-1);
  if (!due) return false;
  const { lastImportDueDate } = card;
  // O banco guarda o vencimento do arquivo, que pode diferir do dia do cartão.
  if (lastImportDueDate && statementDueOf(card, lastImportDueDate)! >= due) return false;
  const closing = closingDateOf(due, card.closingDay!, card.dueDay!);
  return daysBetween(dataThrough, closing) > LATE_STATEMENT_DAYS;
};

export const lateStatementThrough = ({
  period,
  accounts,
  usedAccountIds,
}: ILateStatementInput): Date | null => {
  const range = {
    startDate: spMidnight(period.startDate),
    endDate: spMidnight(period.endDate),
  };
  const lastDay = lastDayOf(range.endDate);
  let oldest: Date | null = null;

  for (const account of accounts) {
    const { id, type, isActive, dataThrough } = account;
    if (!isActive || !dataThrough) continue;
    let late = false;
    // Cartão não depende de uso no período: a fatura faltar é justamente o atraso.
    if (type === 'credit_card') late = isCardBehind(account, dataThrough, range);
    if (type === 'checking' && usedAccountIds.has(id))
      late = daysBetween(dataThrough, lastDay) > LATE_STATEMENT_DAYS;
    if (!late) continue;
    const through = spMidnight(dataThrough);
    if (!oldest || through < oldest) oldest = through;
  }

  return oldest;
};
