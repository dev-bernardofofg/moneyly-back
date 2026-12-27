import type { z } from 'zod';
import type { createTransferSchema } from './schemas/transfer.schema';

export type CreateTransferInput = z.infer<typeof createTransferSchema>;

// A linha do extrato diz a ponta: saída é a conta de origem, entrada é a de destino.
export interface ILinkImportedTransfer {
  type: 'income' | 'expense';
  externalId: string;
}

export interface TransferLeg {
  accountId: string;
  type: 'income' | 'expense';
  amount: number;
  date: Date;
}
