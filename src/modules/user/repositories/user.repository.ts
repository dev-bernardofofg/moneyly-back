import { and, eq, sql } from 'drizzle-orm';
import { db } from '@infra/db';
import { users } from '@infra/db/schema';
import type { NewUser, User } from '@infra/db/schema.types';
import type { DbTransaction } from '@modules/financial-period/financial-period.types';
import type { GoogleInfo } from '../user.types';
import type { IUserRepository } from './IUserRepository';

export const userRepository = {
  async create(userData: Omit<NewUser, 'id' | 'createdAt' | 'updatedAt'>): Promise<User> {
    const [user] = await db.insert(users).values(userData).returning();
    if (!user) throw new Error('Falha ao criar usuário');
    return user;
  },

  async findAll(): Promise<User[]> {
    return db.select().from(users);
  },

  async findByEmail(email: string): Promise<User | null> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    if (!user) return null;
    return user;
  },

  async findByGoogleId(googleId: string): Promise<User | null> {
    const [user] = await db.select().from(users).where(eq(users.googleId, googleId));
    if (!user) return null;
    return user;
  },

  async findById(id: string): Promise<User | null> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    if (!user) return null;
    return user;
  },

  async findByIdWithoutPassword(id: string): Promise<Omit<User, 'password'> | null> {
    const [user] = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        googleId: users.googleId,
        avatar: users.avatar,
        financialDayStart: users.financialDayStart,
        financialDayEnd: users.financialDayEnd,
        firstAccess: users.firstAccess,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .where(eq(users.id, id));
    if (!user) return null;
    return user;
  },

  async linkGoogleAccount(id: string, googleInfo: GoogleInfo): Promise<User | null> {
    const [user] = await db
      .update(users)
      .set({
        googleId: googleInfo.googleId,
        avatar: googleInfo.avatar,
        password: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();
    if (!user) return null;
    return user;
  },

  async updateFinancialPeriod(
    id: string,
    financialDayStart: number,
    financialDayEnd: number
  ): Promise<User | null> {
    const [user] = await db
      .update(users)
      .set({ financialDayStart, financialDayEnd, firstAccess: false, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    if (!user) return null;
    return user;
  },

  async updateIncomeAndPeriod(
    id: string,
    financialDayStart: number,
    financialDayEnd: number
  ): Promise<User | null> {
    const [user] = await db
      .update(users)
      .set({
        financialDayStart,
        financialDayEnd,
        firstAccess: false,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();
    if (!user) return null;
    return user;
  },

  async updateFirstAccess(id: string, firstAccess: boolean): Promise<User | null> {
    const [user] = await db
      .update(users)
      .set({ firstAccess, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    if (!user) return null;
    return user;
  },

  // Compare-and-set: de duas requisições, só uma encontra o primeiro acesso ainda aberto.
  async finishFirstAccess(tx: DbTransaction, id: string): Promise<boolean> {
    const finished = await tx
      .update(users)
      .set({ firstAccess: false, updatedAt: sql`now()` })
      .where(and(eq(users.id, id), eq(users.firstAccess, true)))
      .returning({ id: users.id });
    return finished.length > 0;
  },
} satisfies IUserRepository;

export type { IUserRepository };
