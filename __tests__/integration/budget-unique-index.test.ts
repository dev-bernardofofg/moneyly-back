import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { db } from '@infra/db';
import { budgets, categories, userCategoryPreferences, users } from '@infra/db/schema';
import { app } from '../../src/server';
import { executeDedupe } from '../../src/scripts/dedupe-runner.util';
import { dedupeBudgets } from '../../src/scripts/dedupe-budgets';
import { indexExists, runMigrationFile } from '../setup/migration-sql';

const MIGRATION = '0029_budget_category_unique';
const BUDGET_INDEX = 'budgets_user_category_unique';
const PREFERENCE_INDEX = 'user_category_preferences_user_category_unique';

function one<T>(rows: T[]): T {
  const [row] = rows;
  if (!row) throw new Error('row expected');
  return row;
}

describe('one budget and one preference per user and category (BLOG-15)', () => {
  describe('POST /budgets/ racing itself', () => {
    let token: string;
    let userId: string;
    let categoryId: string;

    beforeAll(async () => {
      const signUp = await request(app)
        .post('/auth/sign-up')
        .send({
          name: 'Budget Race',
          email: `budget-race${Date.now()}@test.com`,
          password: 'password123',
        });
      token = signUp.body.data.accessToken;
      userId = signUp.body.data.user.id;
      const category = await request(app)
        .post('/categories/create')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: `Race ${Date.now()}` });
      categoryId = category.body.data.id;
    });

    it('creates one budget and answers 409 to the loser of a double submit', async () => {
      const send = () =>
        request(app)
          .post('/budgets/')
          .set('Authorization', `Bearer ${token}`)
          .send({ categoryId, monthlyLimit: 1000 });

      const responses = await Promise.all([send(), send(), send()]);

      const statuses = responses.map((response) => response.status).sort();
      expect(statuses).toEqual([201, 409, 409]);
      const rows = await db.select().from(budgets).where(eq(budgets.userId, userId));
      expect(rows).toHaveLength(1);
    });
  });

  describe('on a database that already has duplicates', () => {
    let userId: string;
    let categoryId: string;

    const seedDuplicates = async () => {
      await db.insert(budgets).values([
        { userId, categoryId, monthlyLimit: 100, updatedAt: new Date('2026-01-01') },
        { userId, categoryId, monthlyLimit: 300, updatedAt: new Date('2026-03-01') },
        { userId, categoryId, monthlyLimit: 200, updatedAt: new Date('2026-02-01') },
      ]);
      await db.insert(userCategoryPreferences).values([
        { userId, categoryId, isVisible: true, updatedAt: new Date('2026-01-01') },
        { userId, categoryId, isVisible: false, updatedAt: new Date('2026-03-01') },
      ]);
    };

    beforeAll(async () => {
      const user = one(
        await db
          .insert(users)
          .values({ name: 'Dup', email: `budget-dup${Date.now()}@test.com` })
          .returning()
      );
      userId = user.id;
      categoryId = one(
        await db.insert(categories).values({ userId, name: 'Dup cat' }).returning()
      ).id;
      await db.execute(sql.raw(`DROP INDEX "${BUDGET_INDEX}"`));
      await db.execute(sql.raw(`DROP INDEX "${PREFERENCE_INDEX}"`));
      await seedDuplicates();
    });

    afterAll(async () => {
      // Deixa o banco como as outras suítes esperam: com os dois índices.
      await runMigrationFile(MIGRATION);
    });

    it('warns and skips the indexes instead of failing the migration', async () => {
      await runMigrationFile(MIGRATION);

      expect(await indexExists(BUDGET_INDEX)).toBe(false);
      expect(await indexExists(PREFERENCE_INDEX)).toBe(false);
    });

    it('previews the cleanup without writing, then keeps the latest row on confirm', async () => {
      const preview = await executeDedupe(dedupeBudgets, false);
      expect(preview).toEqual([
        { label: 'budgets', groups: 1, affected: 2 },
        { label: 'user_category_preferences', groups: 1, affected: 1 },
      ]);
      expect(await db.select().from(budgets).where(eq(budgets.userId, userId))).toHaveLength(3);

      await executeDedupe(dedupeBudgets, true);

      const kept = await db.select().from(budgets).where(eq(budgets.userId, userId));
      expect(kept.map((row) => row.monthlyLimit)).toEqual([300]);
      const preferences = await db
        .select()
        .from(userCategoryPreferences)
        .where(eq(userCategoryPreferences.userId, userId));
      expect(preferences.map((row) => row.isVisible)).toEqual([false]);
    });

    it('creates both indexes when the migration file is run again', async () => {
      await runMigrationFile(MIGRATION);

      expect(await indexExists(BUDGET_INDEX)).toBe(true);
      expect(await indexExists(PREFERENCE_INDEX)).toBe(true);
    });
  });
});
