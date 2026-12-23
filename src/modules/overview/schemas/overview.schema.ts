import { z } from 'zod';

export const getDashboardOverviewQuerySchema = z.object({
  periodId: z.string().uuid().optional(),
});

export const getAvailablePeriodsQuerySchema = z.object({});

export const forecastQuerySchema = z.object({
  periodId: z.string().uuid('periodId inválido').optional(),
});

export const cardBillHistoryQuerySchema = z.object({
  accountId: z.string().uuid('accountId inválido'),
});
