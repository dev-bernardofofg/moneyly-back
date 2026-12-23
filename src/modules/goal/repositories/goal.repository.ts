import { and, desc, eq, lte, sql } from 'drizzle-orm';
import { db } from '@infra/db';
import { goalMilestones, goals } from '@infra/db/schema';
import type { Goal, GoalMilestone, NewGoal, NewGoalMilestone } from '@infra/db/schema.types';
import type { GoalWithMilestones, IGoalRepository } from './IGoalRepository';
import { GOAL_MAX_CURRENT_AMOUNT, GOAL_MILESTONE_PERCENTAGES } from '../goal.constants';
import { calculateGoalProgress } from '../helpers/goal-progress';
import { calculateMilestoneAmount } from '../helpers/milestone-amount';

export const goalRepository: IGoalRepository = {
  async create(data: NewGoal): Promise<Goal> {
    const [goal] = await db.insert(goals).values(data).returning();
    if (!goal) throw new Error('Falha ao criar objetivo');

    for (const percentage of GOAL_MILESTONE_PERCENTAGES) {
      const amount = calculateMilestoneAmount(data.targetAmount, percentage);
      await goalRepository.createMilestone({
        goalId: goal.id,
        percentage,
        amount,
      });
    }

    return goal;
  },

  async findById(id: string): Promise<Goal | null> {
    const [goal] = await db.select().from(goals).where(eq(goals.id, id));
    if (goal == null) return null;
    return goal;
  },

  async findByIdAndUserId(id: string, userId: string): Promise<Goal | null> {
    const [goal] = await db
      .select()
      .from(goals)
      .where(and(eq(goals.id, id), eq(goals.userId, userId)));
    if (goal == null) return null;
    return goal;
  },

  async findByUserId(userId: string): Promise<Goal[]> {
    return db.select().from(goals).where(eq(goals.userId, userId)).orderBy(desc(goals.createdAt));
  },

  async findByUserIdActive(userId: string): Promise<Goal[]> {
    return db
      .select()
      .from(goals)
      .where(and(eq(goals.userId, userId), eq(goals.isActive, true)))
      .orderBy(desc(goals.createdAt));
  },

  async update(id: string, userId: string, data: Partial<NewGoal>): Promise<Goal | null> {
    const [goal] = await db
      .update(goals)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(goals.id, id), eq(goals.userId, userId)))
      .returning();
    if (goal == null) return null;
    return goal;
  },

  async delete(id: string, userId: string): Promise<boolean> {
    const result = await db
      .delete(goals)
      .where(and(eq(goals.id, id), eq(goals.userId, userId)))
      .returning();
    return result.length > 0;
  },

  async addAmount(id: string, amount: number): Promise<Goal | null> {
    // Soma no próprio UPDATE: ler, somar e gravar perdia aportes simultâneos.
    const [updatedGoal] = await db
      .update(goals)
      .set({
        currentAmount: sql`coalesce(${goals.currentAmount}, 0) + ${amount}`,
        updatedAt: new Date(),
      })
      // A condição vai no UPDATE para valer também com aportes simultâneos.
      .where(
        and(
          eq(goals.id, id),
          lte(sql`coalesce(${goals.currentAmount}, 0)`, GOAL_MAX_CURRENT_AMOUNT - amount)
        )
      )
      .returning();
    if (updatedGoal == null) return null;

    await goalRepository.syncMilestones(id, false);
    return updatedGoal;
  },

  async syncMilestones(goalId: string, recalculateAmounts: boolean): Promise<void> {
    const goal = await goalRepository.findById(goalId);
    if (!goal) return;

    const currentAmount = Number(goal.currentAmount || 0);
    const milestones = await goalRepository.findMilestonesByGoalId(goalId);

    for (const milestone of milestones) {
      let amount = Number(milestone.amount);
      if (recalculateAmounts)
        amount = calculateMilestoneAmount(goal.targetAmount, milestone.percentage);

      const isReached = currentAmount >= amount;
      const data: Partial<NewGoalMilestone> = { amount };
      let hasChanges = amount !== Number(milestone.amount);
      if (isReached && !milestone.isReached) {
        data.isReached = true;
        data.reachedAt = new Date();
        hasChanges = true;
      }
      // Só a mudança de meta desfaz marco: aporte e edição de valor atual nunca desmarcam.
      if (!isReached && milestone.isReached && recalculateAmounts) {
        data.isReached = false;
        data.reachedAt = null;
        hasChanges = true;
      }
      if (!hasChanges) continue;
      await goalRepository.updateMilestone(milestone.id, data);
    }
  },

  async createMilestone(data: NewGoalMilestone): Promise<GoalMilestone> {
    const [milestone] = await db.insert(goalMilestones).values(data).returning();
    if (!milestone) throw new Error('Falha ao criar marco');
    return milestone;
  },

  async findMilestonesByGoalId(goalId: string): Promise<GoalMilestone[]> {
    return db
      .select()
      .from(goalMilestones)
      .where(eq(goalMilestones.goalId, goalId))
      .orderBy(goalMilestones.percentage);
  },

  async updateMilestone(
    id: string,
    data: Partial<NewGoalMilestone>
  ): Promise<GoalMilestone | null> {
    const [milestone] = await db
      .update(goalMilestones)
      .set(data)
      .where(eq(goalMilestones.id, id))
      .returning();
    if (milestone == null) return null;
    return milestone;
  },

  async getGoalWithMilestones(goalId: string): Promise<GoalWithMilestones | null> {
    const goal = await goalRepository.findById(goalId);
    if (!goal) return null;

    const milestones = await goalRepository.findMilestonesByGoalId(goalId);
    return {
      ...goal,
      milestones,
      progress: calculateGoalProgress(goal),
    };
  },
};

export type { IGoalRepository };
