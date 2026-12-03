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
