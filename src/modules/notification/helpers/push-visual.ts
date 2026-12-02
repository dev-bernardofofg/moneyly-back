import { PUSH_BADGE } from '../notification.constants';
import type { PushVisual } from '../notification.types';

const BADGE = PUSH_BADGE;

export const resolvePushVisual = (type: string, relatedId: string | null): PushVisual => {
  switch (type) {
    case 'budget_alert':
      return { url: '/dashboard', icon: '/icons/budget.png', badge: BADGE };
    case 'bill_reminder':
      return { url: '/recurring-transactions', icon: '/icons/bill.png', badge: BADGE };
    case 'goal_milestone':
      return { url: '/dashboard', icon: '/icons/goal.png', badge: BADGE };
    case 'spending_alert':
      return { url: '/dashboard', icon: '/icons/spending.png', badge: BADGE };
    case 'check_in_reminder':
      return { url: '/check-in', badge: BADGE };
    case 'transaction_income':
      return {
        url: relatedId ? `/transactions?id=${relatedId}` : '/transactions',
        icon: '/icons/income.png',
        badge: BADGE,
      };
    case 'transaction_expense':
      return {
        url: relatedId ? `/transactions?id=${relatedId}` : '/transactions',
        icon: '/icons/expense.png',
        badge: BADGE,
      };
    default:
      return { url: '/dashboard', badge: BADGE };
  }
};
