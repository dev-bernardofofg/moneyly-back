import type { Account } from '@infra/db/schema.types';

export type AccountFreshness = 'fresh' | 'stale' | 'empty';

export type AccountKind = Pick<Account, 'id' | 'type'>;
