import type { AlertStatus, AlertStatusInfo, BudgetStatus } from './notification.types';

export const MILESTONE_COMPLETED_PERCENTAGE = 100;

export const PERCENT_ROUNDING_FACTOR = 10000;

export const REMINDER_WINDOW_DAYS = 3;
export const CHECK_IN_REMINDER_INTERVAL_DAYS = 7;

// O push aparece na tela bloqueada: sem título nem valor. O texto completo fica dentro do app.
export const PUSH_TITLE = 'Moneyly';
export const PUSH_BODY = 'Você tem uma nova notificação. Abra o app para ver.';
export const DEFAULT_PUSH_URL = '/';
export const PUSH_BADGE = '/icons/badge.png';
export const FCM_MAX_BATCH_SIZE = 500;

// Teto de aparelhos por usuário: sem ele dava para inflar o fan-out do envio em lote.
export const MAX_DEVICES_PER_USER = 10;
export const FID_LOG_PREFIX_LENGTH = 8;

export const DEAD_DEVICE_CODES = new Set([
  'messaging/installation-id-not-registered',
  'messaging/registration-token-not-registered',
  'messaging/invalid-recipient',
  'messaging/invalid-argument',
]);

export const ALERT_STATUSES: readonly AlertStatus[] = ['attention', 'warning', 'exceeded'];

export const BUDGET_ALERT_STATUS_MAP: Record<Exclude<BudgetStatus, 'safe'>, AlertStatusInfo> = {
  attention: { severity: 'info', label: 'atingiu 75%' },
  warning: { severity: 'warning', label: 'atingiu 90%' },
  exceeded: { severity: 'danger', label: 'foi excedido' },
};

export const SPENDING_ALERT_STATUS_MAP: Record<Exclude<BudgetStatus, 'safe'>, AlertStatusInfo> = {
  attention: { severity: 'info', label: 'atingiu 75%' },
  warning: { severity: 'warning', label: 'atingiu 90%' },
  exceeded: { severity: 'danger', label: 'ultrapassou 100%' },
};
