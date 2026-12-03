import { ISO_DATE_LENGTH } from '../overview.constants';

export const getOccurrenceKey = (recurringTransactionId: string, date: Date | string) =>
  `${recurringTransactionId}:${new Date(date).toISOString().slice(0, ISO_DATE_LENGTH)}`;
