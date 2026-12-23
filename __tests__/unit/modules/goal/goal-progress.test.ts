import { calculateGoalProgress } from '@modules/goal/helpers/goal-progress';

const goal = (currentAmount: number, targetAmount = 1000000) => ({
  targetAmount,
  currentAmount,
  targetDate: new Date(Date.now() + 86400000 * 30),
});

describe('calculateGoalProgress percentage', () => {
  it('rounds to the nearest percent below the target', () => {
    expect(calculateGoalProgress(goal(500000)).percentage).toBe(50);
  });

  it('does not show 100% while an amount is still missing', () => {
    const progress = calculateGoalProgress(goal(995000));

    expect(progress.percentage).toBe(99);
    expect(progress.remaining).toBe(5000);
  });

  it('shows 100% when the target is reached', () => {
    expect(calculateGoalProgress(goal(1000000)).percentage).toBe(100);
  });

  it('keeps the percentage above 100 when the target is exceeded', () => {
    expect(calculateGoalProgress(goal(1500000)).percentage).toBe(150);
  });
});
