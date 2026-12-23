import { DAY_MS } from '@core/helpers/dates.constants';
import { PERCENT_BASE } from '@core/helpers/percent.constants';
import type { GoalProgress, GoalProgressSource } from '../goal.types';

export function calculateGoalProgress(goal: GoalProgressSource): GoalProgress {
  const targetAmount = Number(goal.targetAmount);
  let currentAmount = 0;
  if (goal.currentAmount != null) currentAmount = Number(goal.currentAmount);
  let percentage = 0;
  if (targetAmount > 0) percentage = Math.round((currentAmount / targetAmount) * PERCENT_BASE);
  if (currentAmount < targetAmount) percentage = Math.min(percentage, PERCENT_BASE - 1);
  const remaining = Math.max(0, targetAmount - currentAmount);
  const daysRemaining = Math.ceil((new Date(goal.targetDate).getTime() - Date.now()) / DAY_MS);
  return { percentage, remaining, daysRemaining };
}
