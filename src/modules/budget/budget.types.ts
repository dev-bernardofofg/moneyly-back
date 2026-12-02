import type { BudgetWithCategory } from './repositories/IBudgetRepository';

export type BudgetProgress = BudgetWithCategory & {
  spent: number;
  remaining: number;
  percentage: number;
  status: string;
};

export interface BudgetPeriodQuery {
  periodId?: string;
}

export interface CreateBudgetData {
  categoryId: string;
  monthlyLimit: number;
}

export interface UpdateBudgetData {
  monthlyLimit: number;
}

export interface BudgetPercentageStatus {
  percentage: number;
  status: string;
}
