import type { z } from 'zod';
import type { PaginationParams } from '@core/helpers/pagination.types';
import type { createCompanySchema, updateCompanySchema } from './schemas/company.schema';
import type { createOvertimeSchema, updateOvertimeSchema } from './schemas/overtime.schema';

export interface OvertimeFilters {
  month?: number;
  year?: number;
  companyId?: string;
}

export type OvertimeListFilters = OvertimeFilters & PaginationParams;

// Vem de req.query: o Express não garante a presença dos campos.
export interface OvertimeSummaryQuery {
  month?: string;
  year?: string;
}

export interface ExportRecord {
  hoursWorked: string | number;
  amount: number;
  company: { name: string };
}

export interface OvertimeCompanyTotal {
  name: string;
  hours: number;
  amount: number;
}

export interface OvertimeTotals {
  hours: number;
  amount: number;
  byCompany: OvertimeCompanyTotal[];
}

export type CreateCompanyInput = z.infer<typeof createCompanySchema>;
export type UpdateCompanyInput = z.infer<typeof updateCompanySchema>;
export type CreateOvertimeInput = z.infer<typeof createOvertimeSchema>;
export type UpdateOvertimeInput = z.infer<typeof updateOvertimeSchema>;
