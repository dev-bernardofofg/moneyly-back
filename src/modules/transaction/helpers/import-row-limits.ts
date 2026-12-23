import { createHash } from 'node:crypto';
import { isWithinYearsOfToday } from '@core/helpers/dates';
import {
  BUSINESS_DATE_MAX_FUTURE_YEARS,
  BUSINESS_DATE_MAX_PAST_YEARS,
} from '@core/helpers/dates.constants';
import {
  IMPORT_HASH_LENGTH,
  IMPORT_MAX_AMOUNT,
  IMPORT_MAX_EXTERNAL_ID,
  IMPORT_MAX_TITLE,
  IMPORT_SANITIZE_MAX_PASSES,
} from '../transaction.constants';
import type { LimitedImportRows, OfxTransaction } from '../transaction.types';
import { sanitizeString } from '@core/middlewares/sanitize';
import { removeNul } from './control-chars';

// Só o que passa de 200 é encurtado: um id desses nunca foi gravado, a confirmação o recusava.
export const fitExternalId = (externalId: string): string => {
  if (externalId.length <= IMPORT_MAX_EXTERNAL_ID) return externalId;
  const hash = createHash('sha1').update(externalId).digest('hex').slice(0, IMPORT_HASH_LENGTH);
  return `${externalId.slice(0, IMPORT_MAX_EXTERNAL_ID - IMPORT_HASH_LENGTH - 1)}#${hash}`;
};

const isAcceptedRow = (row: OfxTransaction): boolean =>
  Number.isInteger(row.amount) &&
  row.amount > 0 &&
  row.amount <= IMPORT_MAX_AMOUNT &&
  isWithinYearsOfToday(row.date, BUSINESS_DATE_MAX_PAST_YEARS, BUSINESS_DATE_MAX_FUTURE_YEARS);

// A confirmação passa o corpo pelo sanitizeData e grava o texto limpo. A prévia devolve o texto já
// limpo, senão o id mostrado (A<1) nunca acha o gravado (A1) e a linha importada volta como nova.
const asStored = (value: string): string => {
  let current = sanitizeString(value);
  for (let pass = 0; pass < IMPORT_SANITIZE_MAX_PASSES; pass++) {
    const next = sanitizeString(current);
    if (next === current) break;
    current = next;
  }
  return current;
};

/**
 * Aplica à prévia os limites que a confirmação cobra. Uma linha fora deles sai sozinha e é
 * contada, em vez de derrubar o lote inteiro na confirmação.
 */
export const limitImportRows = (rows: OfxTransaction[]): LimitedImportRows => {
  const accepted: OfxTransaction[] = [];
  for (const row of rows) {
    const title = asStored(removeNul(row.title).trim().slice(0, IMPORT_MAX_TITLE));
    const externalId = asStored(fitExternalId(removeNul(row.externalId)));
    if (!title || !externalId || !isAcceptedRow(row)) continue;
    accepted.push({ ...row, title, externalId });
  }
  return { rows: accepted, discarded: rows.length - accepted.length };
};
