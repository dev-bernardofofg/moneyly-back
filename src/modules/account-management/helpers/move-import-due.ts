import type { Account } from '@infra/db/schema.types';
import { rebilledDueDate, statementDueOf } from '@modules/account';

// A fatura do último arquivo acompanha as compras dela: senão os dias novos a leem como outra.
export const movedImportDue = (previous: Account, card: Account): Date | null => {
  if (!previous.lastImportDueDate) return null;
  const due = statementDueOf(previous, previous.lastImportDueDate);
  if (!due) return null;
  return rebilledDueDate(due, previous, card);
};
