import type { Account } from '@infra/db/schema.types';

export type AccountFreshness = 'fresh' | 'stale' | 'empty';

export type AccountKind = Pick<Account, 'id' | 'type'>;

export interface BillAmount {
  accountId: string;
  due: Date;
  amount: number;
}

export interface PredictedBillAmount extends BillAmount {
  date: Date;
  // Até onde o cartão já tem dinheiro real: cobrança de antes disso está no extrato.
  covered: Date;
}

export interface InformedBill extends BillAmount {
  informedAt: Date;
}

export interface AppliedInformedBills {
  bills: BillAmount[];
  informedUsed: InformedBill[];
}

export interface InformedBillsSummary {
  amount: number;
  informedAt: string;
}

export interface IBillPaymentOutflow {
  accountId: string;
  amount: number;
  date: Date;
}

export interface IOutflowRange {
  start: Date;
  end: Date;
}

export interface IImportedOutflow {
  id: string;
  amount: number;
  date: Date;
  externalId: string;
}
