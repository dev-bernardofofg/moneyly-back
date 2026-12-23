import { eq, sql } from 'drizzle-orm';
import { db } from '@infra/db';
import { financialPeriods, users } from '@infra/db/schema';
import { constraintExists, runMigrationFile } from '../setup/migration-sql';

const MIGRATION = '0030_period_timeline_constraints';
const ONE_OPEN = 'financial_periods_one_open_excl';
const NO_OVERLAP = 'financial_periods_no_overlap_excl';
const SUFFIX = `${Date.now()}`;

const day = (value: string) => new Date(`${value}T03:00:00Z`);

const errorCodeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return (error as { cause?: { code?: string } }).cause?.code;
  }
  return null;
};

describe('period timeline constraints (BLOG-23)', () => {
  let userId: string;

  const newUser = async (label: string) => {
    const [user] = await db
      .insert(users)
      .values({ name: label, email: `${label}-${SUFFIX}@example.com` })
      .returning();
    return user!.id;
  };

  beforeAll(async () => {
    userId = await newUser('timeline');
  });

  afterAll(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });

  it('rejects a second open period for the same user', async () => {
    await db.insert(financialPeriods).values({
      userId,
      startDate: day('2030-01-01'),
      endDate: day('2030-02-01'),
      expectedEnd: day('2030-02-01'),
    });

    const code = await errorCodeOf(
      db.insert(financialPeriods).values({
        userId,
        startDate: day('2030-02-01'),
        endDate: day('2030-03-01'),
        expectedEnd: day('2030-03-01'),
      })
    );

    expect(code).toBe('23P01');
  });

  it('accepts open periods of different users', async () => {
    const other = await newUser('timeline-other');

    const code = await errorCodeOf(
      db.insert(financialPeriods).values({
        userId: other,
        startDate: day('2030-01-01'),
        endDate: day('2030-02-01'),
        expectedEnd: day('2030-02-01'),
      })
    );

    expect(code).toBeNull();
  });

  it('rejects overlapping periods of the same user and accepts adjacent ones', async () => {
    const overlap = await errorCodeOf(
      db.insert(financialPeriods).values({
        userId,
        startDate: day('2030-01-15'),
        endDate: day('2030-02-15'),
      })
    );
    const adjacent = await errorCodeOf(
      db.insert(financialPeriods).values({
        userId,
        startDate: day('2030-02-01'),
        endDate: day('2030-03-01'),
      })
    );

    expect(overlap).toBe('23P01');
    expect(adjacent).toBeNull();
  });

  it('allows a transient overlap and two open periods inside a transaction when the end state is valid', async () => {
    const code = await errorCodeOf(
      db.transaction(async (tx) => {
        const [first, second] = await tx
          .select()
          .from(financialPeriods)
          .where(eq(financialPeriods.userId, userId))
          .orderBy(financialPeriods.startDate);
        await tx
          .update(financialPeriods)
          .set({ expectedEnd: day('2030-03-01') })
          .where(eq(financialPeriods.id, second!.id));
        await tx
          .update(financialPeriods)
          .set({ expectedEnd: null, endDate: day('2030-03-01') })
          .where(eq(financialPeriods.id, first!.id));
        await tx.delete(financialPeriods).where(eq(financialPeriods.id, second!.id));
      })
    );

    expect(code).toBeNull();
  });

  describe('on a database that already violates them', () => {
    let violatingUser: string;

    beforeAll(async () => {
      violatingUser = await newUser('timeline-dirty');
      await db.execute(sql.raw(`ALTER TABLE financial_periods DROP CONSTRAINT "${ONE_OPEN}"`));
      await db.execute(sql.raw(`ALTER TABLE financial_periods DROP CONSTRAINT "${NO_OVERLAP}"`));
      await db.insert(financialPeriods).values([
        {
          userId: violatingUser,
          startDate: day('2031-01-01'),
          endDate: day('2031-03-01'),
          expectedEnd: day('2031-03-01'),
        },
        {
          userId: violatingUser,
          startDate: day('2031-02-01'),
          endDate: day('2031-04-01'),
          expectedEnd: day('2031-04-01'),
        },
      ]);
    });

    afterAll(async () => {
      await db.delete(financialPeriods).where(eq(financialPeriods.userId, violatingUser));
      await runMigrationFile(MIGRATION);
    });

    it('warns and skips both constraints instead of failing the migration', async () => {
      await runMigrationFile(MIGRATION);

      expect(await constraintExists(ONE_OPEN)).toBe(false);
      expect(await constraintExists(NO_OVERLAP)).toBe(false);
    });

    it('creates them when the migration file is run again after the fix', async () => {
      await db.delete(financialPeriods).where(eq(financialPeriods.userId, violatingUser));

      await runMigrationFile(MIGRATION);

      expect(await constraintExists(ONE_OPEN)).toBe(true);
      expect(await constraintExists(NO_OVERLAP)).toBe(true);
    });
  });
});
