import { sql } from 'drizzle-orm';
import { db } from '@infra/db';
import { CARD_LOCK_NAMESPACE } from '../account.constants';
import type { ICardLockRepository } from './ICardLockRepository';

export const cardLockRepository = {
  // A trava vale até o fim da transação, que fica aberta só para segurá-la: o trabalho usa as próprias conexões.
  async withLock<T>(accountId: string, work: () => Promise<T>): Promise<T> {
    return db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${CARD_LOCK_NAMESPACE}), hashtext(${accountId}))`
      );
      return work();
    });
  },
} satisfies ICardLockRepository;
