import type { OfxTransaction } from '../transaction.types';
import { fitExternalId } from './import-row-limits';

export const qualifiedExternalId = (externalId: string, accountId: string): string =>
  fitExternalId(`${externalId}#${accountId}`);

/**
 * Fatura em PDF e OFX sem número de conta geram ids iguais em contas diferentes, e a unicidade é
 * por usuário: a linha do segundo cartão sumia. O id de sempre continua valendo para quem já o
 * gravou nesta conta; só quando outra conta o tem, a linha ganha o id com a conta no fim.
 * `owners`: id gravado em transação → conta dela. `elsewhere`: ids de transferência e de saída.
 */
export const scopeExternalIds = (
  rows: OfxTransaction[],
  accountId: string,
  owners: Map<string, string>,
  elsewhere: Set<string>
): OfxTransaction[] =>
  rows.map((row) => {
    const legacy = row.externalId;
    const qualified = qualifiedExternalId(legacy, accountId);
    const withAccount = { ...row, externalId: qualified };
    if (owners.get(legacy) === accountId) return row;
    if (owners.get(qualified) === accountId) return withAccount;
    if (owners.has(legacy)) return withAccount;
    if (elsewhere.has(legacy)) return row;
    if (elsewhere.has(qualified)) return withAccount;
    return row;
  });
