import type { DbTransaction } from '@modules/financial-period/financial-period.types';

export interface IDedupeReport {
  label: string;
  groups: number;
  affected: number;
}

export interface IDedupeHolder {
  reports: IDedupeReport[] | null;
}

export interface IGroupCountRow {
  total: string;
}

export type DedupeWork = (tx: DbTransaction) => Promise<IDedupeReport[]>;
