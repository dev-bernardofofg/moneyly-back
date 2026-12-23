import type { NewOvertimeRecord, OvertimeRecord } from '@infra/db/schema.types';
import type { PaginationQuery, PaginationResult } from '@core/helpers/pagination.types';

export interface OvertimeWithCompany extends OvertimeRecord {
  company: { id: string; name: string };
}

export interface OvertimeSummaryByCompany {
  companyId: string;
  companyName: string;
  hours: number;
  amount: number;
}

export interface OvertimeSummary {
  month: number;
  year: number;
  totalHours: number;
  totalAmount: number;
  byCompany: OvertimeSummaryByCompany[];
}

export interface IOvertimeRepository {
  create(data: Omit<NewOvertimeRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<OvertimeRecord>;
  findByIdAndUserId(id: string, userId: string): Promise<OvertimeWithCompany | null>;
  findOverlapping(
    userId: string,
    companyId: string,
    startTime: Date,
    endTime: Date,
    ignoreId?: string
  ): Promise<OvertimeRecord | null>;
  findByUserId(
    userId: string,
    filters?: { month?: number; year?: number; companyId?: string }
  ): Promise<OvertimeWithCompany[]>;
  findByUserIdInDateRange(
    userId: string,
    startDate: Date,
    endDate: Date
  ): Promise<OvertimeWithCompany[]>;
  findByUserIdPaginated(
    userId: string,
    filters: { month?: number; year?: number; companyId?: string },
    pagination: PaginationQuery
  ): Promise<PaginationResult<OvertimeWithCompany>>;
  update(
    id: string,
    userId: string,
    data: Partial<Omit<NewOvertimeRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>
  ): Promise<OvertimeRecord | null>;
  delete(id: string, userId: string): Promise<OvertimeRecord | null>;
  getSummary(userId: string, month: number, year: number): Promise<OvertimeSummary>;
  setTransactionId(id: string, transactionId: string): Promise<void>;
  clearTransactionId(id: string, userId: string): Promise<void>;
}
