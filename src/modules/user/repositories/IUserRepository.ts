import type { NewUser, User } from '@infra/db/schema.types';
import type { DbTransaction } from '@modules/financial-period/financial-period.types';
import type { GoogleInfo } from '../user.types';

export interface IUserRepository {
  create(userData: Omit<NewUser, 'id' | 'createdAt' | 'updatedAt'>): Promise<User>;
  findAll(): Promise<User[]>;
  findByEmail(email: string): Promise<User | null>;
  findByGoogleId(googleId: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  findByIdWithoutPassword(id: string): Promise<Omit<User, 'password'> | null>;
  linkGoogleAccount(id: string, googleInfo: GoogleInfo): Promise<User | null>;
  updateFinancialPeriod(
    id: string,
    financialDayStart: number,
    financialDayEnd: number
  ): Promise<User | null>;
  updateIncomeAndPeriod(
    id: string,
    financialDayStart: number,
    financialDayEnd: number
  ): Promise<User | null>;
  updateFirstAccess(id: string, firstAccess: boolean): Promise<User | null>;
  finishFirstAccess(tx: DbTransaction, id: string): Promise<boolean>;
}
