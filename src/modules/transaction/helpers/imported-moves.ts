import type { Transfer } from '@infra/db/schema.types';
import type { IImportedOutflow } from '@modules/account';
import type { ReconcileCandidate } from '../transaction.types';

export const outflowCandidates = (outflows: IImportedOutflow[]): ReconcileCandidate[] =>
  outflows.map((outflow) => ({ ...outflow, type: 'expense', recurringTransactionId: null }));

// Só a ponta desta conta. Sem id de extrato (digitada no app), a linha pode ser confirmada nela.
export const transferCandidates = (
  transfers: Transfer[],
  accountId: string
): ReconcileCandidate[] => {
  const candidates: ReconcileCandidate[] = [];
  for (const { id, amount, date, ...transfer } of transfers) {
    const move = { id, amount, date, recurringTransactionId: null };
    if (transfer.fromAccountId === accountId) {
      candidates.push({ ...move, type: 'expense', externalId: transfer.fromExternalId });
    }
    if (transfer.toAccountId === accountId) {
      candidates.push({ ...move, type: 'income', externalId: transfer.toExternalId });
    }
  }
  return candidates;
};
