import { and, count, desc, eq, gte, lt, lte, ne, gt, sql } from 'drizzle-orm';
import { db } from '@infra/db';
import { companies, overtimeRecords } from '@infra/db/schema';
import type { NewOvertimeRecord, OvertimeRecord } from '@infra/db/schema.types';
import { PaginationHelper } from '@core/helpers/pagination';
import type { PaginationQuery, PaginationResult } from '@core/helpers/pagination.types';
import type {
  IOvertimeRepository,
  OvertimeSummary,
  OvertimeWithCompany,
} from './IOvertimeRepository';
import { OVERTIME_BASE_SELECT } from '../overtime.constants';
import type { OvertimeFilters } from '../overtime.types';

export const overtimeRepository = {
  async create(
    data: Omit<NewOvertimeRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<OvertimeRecord> {
    const [record] = await db.insert(overtimeRecords).values(data).returning();
    if (!record) throw new Error('Falha ao criar registro de hora extra');
    return record;
  },

  async findByIdAndUserId(id: string, userId: string): Promise<OvertimeWithCompany | null> {
    const [record] = await db
      .select(OVERTIME_BASE_SELECT)
      .from(overtimeRecords)
      .innerJoin(companies, eq(overtimeRecords.companyId, companies.id))
      .where(and(eq(overtimeRecords.id, id), eq(overtimeRecords.userId, userId)));
    if (!record) return null;
    return record;
  },

  async findOverlapping(
    userId: string,
    companyId: string,
    startTime: Date,
    endTime: Date,
    ignoreId?: string
  ): Promise<OvertimeRecord | null> {
    const conditions = [
      eq(overtimeRecords.userId, userId),
      eq(overtimeRecords.companyId, companyId),
      lt(overtimeRecords.startTime, endTime),
      gt(overtimeRecords.endTime, startTime),
    ];
    if (ignoreId) conditions.push(ne(overtimeRecords.id, ignoreId));
    const [record] = await db
      .select()
      .from(overtimeRecords)
      .where(and(...conditions))
      .limit(1);
    if (!record) return null;
    return record;
  },

  async findByUserId(userId: string, filters?: OvertimeFilters): Promise<OvertimeWithCompany[]> {
    const conditions = [eq(overtimeRecords.userId, userId)];
    if (filters?.month !== undefined) conditions.push(eq(overtimeRecords.month, filters.month));
    if (filters?.year !== undefined) conditions.push(eq(overtimeRecords.year, filters.year));
    if (filters?.companyId) conditions.push(eq(overtimeRecords.companyId, filters.companyId));

    return db
      .select(OVERTIME_BASE_SELECT)
      .from(overtimeRecords)
      .innerJoin(companies, eq(overtimeRecords.companyId, companies.id))
      .where(and(...conditions))
      .orderBy(desc(overtimeRecords.startTime));
  },

  async findByUserIdInDateRange(
    userId: string,
    startDate: Date,
    endDate: Date
  ): Promise<OvertimeWithCompany[]> {
    return db
      .select(OVERTIME_BASE_SELECT)
      .from(overtimeRecords)
      .innerJoin(companies, eq(overtimeRecords.companyId, companies.id))
      .where(
        and(
          eq(overtimeRecords.userId, userId),
          gte(overtimeRecords.startTime, startDate),
          lte(overtimeRecords.startTime, endDate)
        )
      )
      .orderBy(desc(overtimeRecords.startTime));
  },

  async findByUserIdPaginated(
    userId: string,
    filters: OvertimeFilters,
    pagination: PaginationQuery
  ): Promise<PaginationResult<OvertimeWithCompany>> {
    const conditions = [eq(overtimeRecords.userId, userId)];
    if (filters.month !== undefined) conditions.push(eq(overtimeRecords.month, filters.month));
    if (filters.year !== undefined) conditions.push(eq(overtimeRecords.year, filters.year));
    if (filters.companyId) conditions.push(eq(overtimeRecords.companyId, filters.companyId));

    const [totalResult, rows] = await Promise.all([
      db
        .select({ value: count() })
        .from(overtimeRecords)
        .where(and(...conditions)),
      db
        .select(OVERTIME_BASE_SELECT)
        .from(overtimeRecords)
        .innerJoin(companies, eq(overtimeRecords.companyId, companies.id))
        .where(and(...conditions))
        .orderBy(desc(overtimeRecords.startTime))
        .limit(pagination.limit)
        .offset(pagination.offset),
    ]);

    let total = 0;
    const totalRow = totalResult[0];
    if (totalRow) total = totalRow.value;
    const page = Math.floor(pagination.offset / pagination.limit) + 1;
    return PaginationHelper.createPaginationResult(rows, total, page, pagination.limit);
  },

  async update(
    id: string,
    userId: string,
    data: Partial<Omit<NewOvertimeRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>
  ): Promise<OvertimeRecord | null> {
    const [record] = await db
      .update(overtimeRecords)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(overtimeRecords.id, id), eq(overtimeRecords.userId, userId)))
      .returning();
    if (!record) return null;
    return record;
  },

  async delete(id: string, userId: string): Promise<OvertimeRecord | null> {
    const [record] = await db
      .delete(overtimeRecords)
      .where(and(eq(overtimeRecords.id, id), eq(overtimeRecords.userId, userId)))
      .returning();
    if (!record) return null;
    return record;
  },

  async getSummary(userId: string, month: number, year: number): Promise<OvertimeSummary> {
    const rows = await db
      .select({
        companyId: companies.id,
        companyName: companies.name,
        hours: sql<string>`sum(${overtimeRecords.hoursWorked})`,
        amount: sql<string>`sum(${overtimeRecords.amount})`,
      })
      .from(overtimeRecords)
      .innerJoin(companies, eq(overtimeRecords.companyId, companies.id))
      .where(
        and(
          eq(overtimeRecords.userId, userId),
          eq(overtimeRecords.month, month),
          eq(overtimeRecords.year, year)
        )
      )
      .groupBy(companies.id, companies.name);

    const byCompany = rows.map((r) => {
      let hours = 0;
      if (r.hours != null) hours = Number(r.hours);
      let amount = 0;
      if (r.amount != null) amount = Number(r.amount);
      return { companyId: r.companyId, companyName: r.companyName, hours, amount };
    });

    const totalHours = byCompany.reduce((acc, r) => acc + r.hours, 0);
    const totalAmount = byCompany.reduce((acc, r) => acc + r.amount, 0);

    return { month, year, totalHours, totalAmount, byCompany };
  },

  async setTransactionId(id: string, transactionId: string): Promise<void> {
    await db
      .update(overtimeRecords)
      .set({ transactionId, updatedAt: new Date() })
      .where(eq(overtimeRecords.id, id));
  },

  async clearTransactionId(id: string, userId: string): Promise<void> {
    await db
      .update(overtimeRecords)
      .set({ transactionId: null, updatedAt: new Date() })
      .where(and(eq(overtimeRecords.id, id), eq(overtimeRecords.userId, userId)));
  },
} satisfies IOvertimeRepository;

export type { IOvertimeRepository };
