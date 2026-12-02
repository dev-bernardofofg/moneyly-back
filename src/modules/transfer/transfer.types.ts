import type { z } from 'zod';
import type { createTransferSchema } from './schemas/transfer.schema';

export type CreateTransferInput = z.infer<typeof createTransferSchema>;

export interface TransferLeg {
  accountId: string;
  type: 'income' | 'expense';
  amount: number;
  date: Date;
}
