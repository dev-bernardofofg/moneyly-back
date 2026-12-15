import type { AccountKind } from '../account.types';

export const cardIdsOf = (accounts: AccountKind[]): Set<string> =>
  new Set(accounts.filter(({ type }) => type === 'credit_card').map(({ id }) => id));
