import type { z } from 'zod';
import type { NewNotification } from '@infra/db/schema.types';
import type { registerDeviceSchema } from './schemas/device-registration.schema';
import type { notificationQuerySchema } from './schemas/notification.schema';

export interface PushVisual {
  url: string;
  icon?: string;
  image?: string;
  badge?: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  notificationId?: string;
  type?: string;
  relatedId?: string;
  icon?: string;
  image?: string;
  badge?: string;
}

export type NotificationInput = Omit<NewNotification, 'id' | 'createdAt'>;

export type RegisterDeviceInput = z.infer<typeof registerDeviceSchema>;

export interface RegisterDeviceResult {
  registered: true;
}

export interface UnregisterDeviceResult {
  unregistered: true;
}

export interface ReachedMilestone {
  percentage: number;
}

export interface MilestoneGoal {
  id: string;
  title: string;
  targetAmount: number;
  currentAmount: number | null;
}

export type AlertStatus = 'attention' | 'warning' | 'exceeded';

export type BudgetStatus = 'safe' | AlertStatus;

export type SpendingStatus = BudgetStatus;

export interface AlertStatusInfo {
  severity: 'info' | 'warning' | 'danger';
  label: string;
}

export type ErrorWithCause = Error & { cause?: unknown };

export type NotificationQuery = z.infer<typeof notificationQuerySchema>;
