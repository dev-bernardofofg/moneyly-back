import { asc, desc, gte, sql } from 'drizzle-orm';
import { db } from '@infra/db';
import { cdiRates } from '@infra/db/schema';
import type { NewCdiRate } from '@infra/db/schema.types';
import type { CdiRate } from '../market-rate.types';
import type { ICdiRateRepository } from './ICdiRateRepository';

export const cdiRateRepository = {
  async findLatestDate(): Promise<Date | null> {
    const [row] = await db
      .select({ date: cdiRates.date })
      .from(cdiRates)
      .orderBy(desc(cdiRates.date))
      .limit(1);
    if (!row) return null;
    return row.date;
  },

  async upsertMany(rates: NewCdiRate[]): Promise<void> {
    if (rates.length === 0) return;
    // Upsert de várias linhas: o builder não referencia a linha recusada, só o SQL `excluded`.
    await db
      .insert(cdiRates)
      .values(rates)
      .onConflictDoUpdate({ target: cdiRates.date, set: { rate: sql`excluded.rate` } });
  },

  async findSince(since: Date): Promise<CdiRate[]> {
    const rows = await db
      .select({ date: cdiRates.date, rate: cdiRates.rate })
      .from(cdiRates)
      .where(gte(cdiRates.date, since))
      .orderBy(asc(cdiRates.date));
    // numeric volta como string do driver.
    return rows.map((row) => ({ date: row.date, rate: Number(row.rate) }));
  },
} satisfies ICdiRateRepository;
