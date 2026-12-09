import type { db } from '@infra/db';

export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface ConvertOptions {
  confirm: boolean;
}

export interface ConvertResult {
  deposits: number;
  depositsTotal: number;
  withdrawals: number;
  withdrawalsTotal: number;
  // Null quando a conta não tem saldo inicial: sem ele não há saldo para conferir.
  balanceBefore: number | null;
  balanceAfter: number | null;
}

export interface SavingsCandidate {
  id: string;
  type: 'income' | 'expense';
  amount: number;
  date: Date;
  externalId: string;
}
