import { eq } from 'drizzle-orm';
import { db } from '@infra/db';
import { goalMilestones, goals } from '@infra/db/schema';

export async function checkMilestones(goalId: string, currentAmount: number): Promise<void> {
  const milestones = await db
    .select()
    .from(goalMilestones)
    .where(eq(goalMilestones.goalId, goalId))
    .orderBy(goalMilestones.percentage);
  const [goal] = await db.select().from(goals).where(eq(goals.id, goalId));
  if (!goal) return;

  for (const milestone of milestones) {
    if (!milestone.isReached && currentAmount >= Number(milestone.amount)) {
      await db
        .update(goalMilestones)
        .set({ isReached: true, reachedAt: new Date() })
        .where(eq(goalMilestones.id, milestone.id));
    }
  }
}
