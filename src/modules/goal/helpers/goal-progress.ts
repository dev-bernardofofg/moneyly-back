import type { GoalProgress, GoalProgressSource } from '../goal.types';

export function calculateGoalProgress(goal: GoalProgressSource): GoalProgress {
  const targetAmount = Number(goal.targetAmount);
  let currentAmount = 0;
  if (goal.currentAmount != null) currentAmount = Number(goal.currentAmount);
  const percentage = targetAmount > 0 ? Math.round((currentAmount / targetAmount) * 100) : 0;
  const remaining = Math.max(0, targetAmount - currentAmount);
  const daysRemaining = Math.ceil(
    (new Date(goal.targetDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
  );
  return { percentage, remaining, daysRemaining };
}
