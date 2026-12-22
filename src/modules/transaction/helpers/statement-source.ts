import {
  BILL_LINE_PREFIXES,
  NUBANK_ADJUSTMENT_ID,
  NUBANK_YIELD_ID,
} from '../transaction.constants';

export const isYieldExternalId = (externalId: string) => NUBANK_YIELD_ID.test(externalId);

export const isPdfExternalId = (externalId: string) =>
  BILL_LINE_PREFIXES.some((prefix) => externalId.startsWith(prefix)) ||
  isYieldExternalId(externalId) ||
  NUBANK_ADJUSTMENT_ID.test(externalId);
