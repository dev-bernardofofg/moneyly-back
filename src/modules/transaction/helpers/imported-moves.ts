import type { Transfer } from '@infra/db/schema.types';
import type { IImportedOutflow } from '@modules/account';
import type { ReconcileCandidate } from '../transaction.types';

export const outflowCandidates = (outflows: IImportedOutflow[]): ReconcileCandidate[] =>
  outflows.map((outflow) => ({ ...outflow, type: 'expense', recurringTransactionId: null }));

/**
 * Pontas de transferência que vieram do extrato desta conta. A ponta sem id fica de fora: foi
 * digitada no app ou é a da outra conta, e nada garante que seja esta linha.
 */
export const transferCandidates = (
  transfers: Transfer[],
  accountId: string
): ReconcileCandidate[] => {
  const candidates: ReconcileCandidate[] = [];
  for (const { id, amount, date, ...transfer } of transfers) {
    const move = { id, amount, date, recurringTransactionId: null };
    if (transfer.fromAccountId === accountId && transfer.fromExternalId) {
      candidates.push({ ...move, type: 'expense', externalId: transfer.fromExternalId });
    }
    if (transfer.toAccountId === accountId && transfer.toExternalId) {
      candidates.push({ ...move, type: 'income', externalId: transfer.toExternalId });
    }
  }
  return candidates;
};
