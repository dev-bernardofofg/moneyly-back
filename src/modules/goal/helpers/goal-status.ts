import { GOAL_STATUS_THRESHOLD } from '../goal.constants';
import type { GoalMilestoneSummary } from '../goal.types';

export const calculateGoalStatus = (percentage: number, daysRemaining: number): string => {
  if (percentage >= GOAL_STATUS_THRESHOLD.COMPLETED) return 'completed';
  if (daysRemaining < 0) return 'overdue';
  if (percentage >= GOAL_STATUS_THRESHOLD.ON_TRACK) return 'on-track';
  if (percentage >= GOAL_STATUS_THRESHOLD.GOOD_PROGRESS) return 'good-progress';
  if (percentage >= GOAL_STATUS_THRESHOLD.EARLY_STAGE) return 'early-stage';
  return 'just-started';
};

export const getNextMilestone = (
  milestones: GoalMilestoneSummary[]
): GoalMilestoneSummary | undefined => {
  const unreachedMilestones = milestones.filter((m) => !m.isReached);
  return unreachedMilestones[0];
};
