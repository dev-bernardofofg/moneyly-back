import { z } from 'zod';

export const getDashboardOverviewQuerySchema = z.object({
  periodId: z.string().uuid().optional(),
});

export const getAvailablePeriodsQuerySchema = z.object({});

export const forecastQuerySchema = z.object({
  periodId: z.string().uuid('periodId inválido').optional(),
});

export const insightPlacesQuerySchema = z.object({
  periodId: z.string().uuid('periodId inválido'),
  categoryId: z.string().uuid('categoryId inválido'),
});

export const cardBillHistoryQuerySchema = z.object({
  accountId: z.string().uuid('accountId inválido'),
});
