import type { Goal, GoalMilestone } from '@infra/db/schema.types';

export interface GoalProgress {
  percentage: number;
  remaining: number;
  daysRemaining: number;
}

export type GoalProgressSource = Pick<Goal, 'targetAmount' | 'currentAmount' | 'targetDate'>;

export type GoalMilestoneSummary = Pick<
  GoalMilestone,
  'id' | 'percentage' | 'amount' | 'isReached'
>;

export interface CreateGoalInput {
  title: string;
  description?: string;
  targetAmount: number;
  targetDate: string;
}

export interface UpdateGoalInput {
  title?: string;
  description?: string;
  targetAmount?: number;
  targetDate?: string;
  currentAmount?: number;
  isActive?: boolean;
}

export interface GoalUpdateData {
  title?: string;
  description?: string | null;
  targetAmount?: number;
  targetDate?: Date;
  currentAmount?: number;
  isActive?: boolean;
}
