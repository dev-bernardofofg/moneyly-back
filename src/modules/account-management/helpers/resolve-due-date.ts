import { spMidnight } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { nearestDueDate } from '@modules/account/helpers/billing-date';

// Data informada vira o vencimento real do cartão: o front não precisa acertar o dia exato.
export const resolveDueDate = (card: Account, date: string) =>
  nearestDueDate(card.dueDay!, spMidnight(date));
