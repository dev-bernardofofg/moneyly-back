import { and, eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { db } from '@infra/db';
import {
  accounts,
  budgets,
  categories,
  transactions,
  userCategoryPreferences,
  users,
} from '@infra/db/schema';
import { insertGlobalCategories } from '@infra/db/seed';
import { app } from '../../src/server';
import { dedupeAccounts } from '../../src/scripts/dedupe-accounts';
import { dedupeGlobalCategories } from '../../src/scripts/dedupe-global-categories';
import { executeDedupe } from '../../src/scripts/dedupe-runner.util';
import { indexExists, runMigrationFile } from '../setup/migration-sql';

const MIGRATION = '0031_account_and_global_category_names';
const ACCOUNT_INDEX = 'accounts_user_name_unique';
const CATEGORY_INDEX = 'categories_global_name_unique';
const SUFFIX = `${Date.now()}`;

function one<T>(rows: T[]): T {
  const [row] = rows;
  if (!row) throw new Error('row expected');
  return row;
}

const newUser = async (label: string) =>
  one(
    await db
      .insert(users)
      .values({ name: label, email: `${label}-${SUFFIX}@example.com` })
      .returning()
  ).id;

describe('unique account and global category names (BCON-06)', () => {
  describe('POST /accounts racing itself', () => {
    it('creates one account and answers 409 to the others of a double submit', async () => {
      const signUp = await request(app)
        .post('/auth/sign-up')
        .send({
          name: 'Account Race',
          email: `account-race-${SUFFIX}@test.com`,
          password: 'password123',
        });
      const token = signUp.body.data.accessToken;
      const send = () =>
        request(app)
          .post('/accounts')
          .set('Authorization', `Bearer ${token}`)
          .send({ name: 'Nubank', type: 'checking' });

      const responses = await Promise.all([send(), send(), send()]);

      expect(responses.map((response) => response.status).sort()).toEqual([201, 409, 409]);
      const rows = await db
        .select()
        .from(accounts)
        .where(and(eq(accounts.userId, signUp.body.data.user.id), eq(accounts.name, 'Nubank')));
      expect(rows).toHaveLength(1);
    });
  });

  describe('createGlobalCategories racing itself', () => {
    it('inserts the set once when two sign-ups run it together', async () => {
      await insertGlobalCategories();

      await Promise.all([insertGlobalCategories(), insertGlobalCategories()]);

      const names = (
        await db
          .select({ name: categories.name })
          .from(categories)
          .where(eq(categories.isGlobal, true))
      ).map((row) => row.name.toLowerCase());
      expect(new Set(names).size).toBe(names.length);
    });
  });

  describe('accounts: a database that already has duplicates', () => {
    let userId: string;

    beforeAll(async () => {
      userId = await newUser('dup-accounts');
      await db.execute(sql.raw(`DROP INDEX "${ACCOUNT_INDEX}"`));
      await db.insert(accounts).values([
        { userId, name: 'Nubank', type: 'checking', createdAt: new Date('2026-01-01') },
        { userId, name: 'nubank', type: 'checking', createdAt: new Date('2026-02-01') },
        { userId, name: 'Nubank', type: 'savings', createdAt: new Date('2026-03-01') },
        { userId, name: 'Nubank', type: 'checking', isActive: false },
      ]);
    });

    afterAll(async () => {
      await runMigrationFile(MIGRATION);
    });

    it('warns and skips the index instead of failing the migration', async () => {
      await runMigrationFile(MIGRATION);

      expect(await indexExists(ACCOUNT_INDEX)).toBe(false);
    });

    it('renames the repeated active accounts, deletes nothing and keeps the oldest name', async () => {
      const preview = await executeDedupe(dedupeAccounts, false);
      expect(preview).toEqual([{ label: 'accounts renomeadas', groups: 1, affected: 2 }]);

      await executeDedupe(dedupeAccounts, true);

      const rows = await db
        .select()
        .from(accounts)
        .where(eq(accounts.userId, userId))
        .orderBy(accounts.createdAt);
      expect(rows).toHaveLength(4);
      const active = rows.filter((row) => row.isActive).map((row) => row.name);
      expect(active).toEqual(['Nubank', 'nubank (2)', 'Nubank (3)']);
    });

    it('creates the index when the migration file is run again', async () => {
      await runMigrationFile(MIGRATION);

      expect(await indexExists(ACCOUNT_INDEX)).toBe(true);
    });
  });

  describe('global categories: a database that already has duplicates', () => {
    let userId: string;
    let otherUserId: string;
    let keepId: string;
    let copyId: string;
    const name = `Duplicada ${SUFFIX}`;

    beforeAll(async () => {
      userId = await newUser('dup-cats');
      otherUserId = await newUser('dup-cats-other');
      await db.execute(sql.raw(`DROP INDEX "${CATEGORY_INDEX}"`));
      keepId = one(
        await db
          .insert(categories)
          .values({ name, isGlobal: true, createdAt: new Date('2020-01-01') })
          .returning()
      ).id;
      copyId = one(
        await db
          .insert(categories)
          .values({ name: name.toUpperCase(), isGlobal: true, createdAt: new Date('2020-02-01') })
          .returning()
      ).id;
      const account = one(
        await db.insert(accounts).values({ userId, name: 'Conta', type: 'checking' }).returning()
      );
      await db.insert(transactions).values({
        userId,
        accountId: account.id,
        categoryId: copyId,
        type: 'expense',
        title: 'Mercado',
        amount: 100,
      });
      await db.insert(budgets).values([
        { userId, categoryId: keepId, monthlyLimit: 10 },
        { userId, categoryId: copyId, monthlyLimit: 20 },
        { userId: otherUserId, categoryId: copyId, monthlyLimit: 30 },
      ]);
      await db.insert(userCategoryPreferences).values({ userId, categoryId: copyId });
    });

    afterAll(async () => {
      await runMigrationFile(MIGRATION);
    });

    it('warns and skips the index instead of failing the migration', async () => {
      await runMigrationFile(MIGRATION);

      expect(await indexExists(CATEGORY_INDEX)).toBe(false);
    });

    it('merges the copy into the oldest category without losing or duplicating references', async () => {
      await executeDedupe(dedupeGlobalCategories, true);

      const remaining = await db
        .select()
        .from(categories)
        .where(sql`lower(${categories.name}) = lower(${name})`);
      expect(remaining.map((row) => row.id)).toEqual([keepId]);
      const moved = await db.select().from(transactions).where(eq(transactions.userId, userId));
      expect(moved.map((row) => row.categoryId)).toEqual([keepId]);
      const userBudgets = await db.select().from(budgets).where(eq(budgets.userId, userId));
      expect(userBudgets.map((row) => row.monthlyLimit)).toEqual([10]);
      const otherBudgets = await db.select().from(budgets).where(eq(budgets.userId, otherUserId));
      expect(otherBudgets.map((row) => row.categoryId)).toEqual([keepId]);
      const preferences = await db
        .select()
        .from(userCategoryPreferences)
        .where(eq(userCategoryPreferences.userId, userId));
      expect(preferences.map((row) => row.categoryId)).toEqual([keepId]);
    });

    it('creates the index when the migration file is run again', async () => {
      await runMigrationFile(MIGRATION);

      expect(await indexExists(CATEGORY_INDEX)).toBe(true);
    });
  });
});
