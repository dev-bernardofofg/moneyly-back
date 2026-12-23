import { companies, overtimeRecords } from '@infra/db/schema';

export const OVERTIME_BASE_SELECT = {
  id: overtimeRecords.id,
  userId: overtimeRecords.userId,
  companyId: overtimeRecords.companyId,
  description: overtimeRecords.description,
  startTime: overtimeRecords.startTime,
  endTime: overtimeRecords.endTime,
  hoursWorked: overtimeRecords.hoursWorked,
  hourlyRateSnapshot: overtimeRecords.hourlyRateSnapshot,
  amount: overtimeRecords.amount,
  month: overtimeRecords.month,
  year: overtimeRecords.year,
  transactionId: overtimeRecords.transactionId,
  createdAt: overtimeRecords.createdAt,
  updatedAt: overtimeRecords.updatedAt,
  company: { id: companies.id, name: companies.name },
} as const;

export const OVERTIME_MAX_HOURS = 24;
export const MS_PER_HOUR = 60 * 60 * 1000;
// A coluna guarda 2 casas: o valor sai das horas já arredondadas, para somar igual ao resumo.
export const HOURS_DECIMALS_FACTOR = 100;
