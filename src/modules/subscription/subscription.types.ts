export type SubscriptionCadence = 'weekly' | 'monthly' | 'yearly';

export interface SubscriptionCandidate {
  title: string;
  categoryId: string;
  categoryName: string;
  averageAmount: number;
  occurrences: number;
  cadence: SubscriptionCadence;
  firstDate: string;
  lastDate: string;
  nextEstimatedDate: string;
  monthlyCost: number;
}

export interface ConvertSubscriptionInput {
  title: string;
  amount: number;
  categoryId: string;
  cadence: SubscriptionCadence;
  nextEstimatedDate: Date;
  description?: string;
  idempotencyKey?: string;
}

export interface TitledRecurrence {
  title: string;
}
