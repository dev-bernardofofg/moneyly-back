import { z } from 'zod';
import type { CardOpenBill } from '@infra/db/schema.types';
import type { CardOpenBillValue } from '@modules/account/repositories/ICardOpenBillRepository';
import type { CdiRate } from '@modules/market-rate';
import type { TransferLeg } from '@modules/transfer/transfer.types';
import { createAccountSchema, updateAccountSchema } from './schemas/account.schema';

export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export interface OpenBill {
  dueDate: Date;
  amount: number | null;
  informedAt: Date | null;
}

export interface BillingDayGroup {
  date: Date;
  billDueDate: Date | null;
  ids: string[];
}

export interface BillingAssignment {
  periodId: string;
  billDueDate: Date | null;
  ids: string[];
}

export interface BillingPlan {
  assignments: BillingAssignment[];
  rowIds: string[];
}

export interface OpenBillMove {
  removed: CardOpenBill[];
  added: CardOpenBillValue[];
}

export interface SavingsYieldInput {
  openingBalance: number;
  since: Date;
  cdiPercent: number;
  rates: CdiRate[];
  // Pernas da caixinha com data depois de since.
  legs: TransferLeg[];
}

export interface SavingsYield {
  estimatedYield: number | null;
  yieldThrough: Date | null;
}
