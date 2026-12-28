import type { Account, NewAccount } from '@infra/db/schema.types';
import type { DbExecutor } from '@modules/financial-period';

export type AccountUpdate = Partial<
  Pick<
    NewAccount,
    | 'name'
    | 'closingDay'
    | 'dueDay'
    | 'creditLimit'
    | 'lastImportDueDate'
    | 'isActive'
    | 'openingBalance'
    | 'openingBalanceDate'
    | 'cdiPercent'
  >
>;

export type AccountCreate = Omit<NewAccount, 'id' | 'createdAt' | 'updatedAt'>;

export interface AccountImportRecord {
  statementKey?: string;
  from: Date | null;
  through: Date;
  dueDate: Date | null;
}

export interface IAccountRepository {
  create(data: AccountCreate): Promise<Account | null>;
  findActiveByUserId(userId: string): Promise<Account[]>;
  findActiveCards(): Promise<Account[]>;
  findAllActive(): Promise<Account[]>;
  findAllByUserId(userId: string): Promise<Account[]>;
  findByIdAndUserId(id: string, userId: string): Promise<Account | null>;
  findActiveByName(userId: string, name: string): Promise<Account | null>;
  findByStatementKey(userId: string, key: string): Promise<Account | null>;
  recordImport(
    id: string,
    userId: string,
    data: AccountImportRecord,
    executor?: DbExecutor
  ): Promise<void>;
  findDefault(userId: string): Promise<Account | null>;
  ensureDefault(userId: string): Promise<Account>;
  update(
    id: string,
    userId: string,
    data: AccountUpdate,
    executor?: DbExecutor
  ): Promise<Account | null>;
}
