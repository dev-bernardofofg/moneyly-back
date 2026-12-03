import { z } from 'zod';
import { createAccountSchema, updateAccountSchema } from './schemas/account.schema';

export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export interface BillingDayGroup {
  date: Date;
  ids: string[];
}
