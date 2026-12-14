import type { Account } from '@infra/db/schema.types';
import { projectCardInstallments } from '../helpers/project-installments';
import { transactionRepository } from '../repositories/transaction.repository';

export const projectedInstallments = async (
  userId: string,
  cards: Pick<Account, 'id' | 'dueDay'>[]
) => {
  const cardIds = cards.map((card) => card.id);
  const rows = await transactionRepository.findBillLines(userId, cardIds);
  return projectCardInstallments(rows, cards);
};
