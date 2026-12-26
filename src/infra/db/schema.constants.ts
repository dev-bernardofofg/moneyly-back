export const TRANSACTION_TYPES = ['income', 'expense'] as const;
export const ACCOUNT_TYPES = ['checking', 'credit_card', 'savings'] as const;
export const BILL_PAYMENT_SOURCES = ['manual', 'import'] as const;
export const RECURRING_FREQUENCIES = ['daily', 'weekly', 'monthly', 'yearly'] as const;
export const NOTIFICATION_TYPES = [
  'budget_alert',
  'bill_reminder',
  'goal_milestone',
  'spending_alert',
  'transaction_income',
  'transaction_expense',
  'check_in_reminder',
] as const;
export const NOTIFICATION_SEVERITIES = ['info', 'warning', 'danger'] as const;
export const FORECAST_CONFIDENCES = ['low', 'medium', 'high'] as const;
