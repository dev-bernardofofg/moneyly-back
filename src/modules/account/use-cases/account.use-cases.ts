import { BadRequestError } from '@core/errors';
import { cardIdsOf } from '../helpers/card-ids';
import type { Account } from '@infra/db/schema.types';
import { accountRepository } from '../repositories/account.repository';
import { cardLockRepository } from '../repositories/card-lock.repository';
import { validateActiveAccount } from '../validations/account.validation';

/** Conta informada (validada) ou a padrão do usuário. Usado por todo caminho que cria transação. */
export const resolveAccount = async (userId: string, accountId?: string | null) => {
  if (!accountId) return accountRepository.ensureDefault(userId);
  const account = await validateActiveAccount(accountId, userId);
  if (account.type === 'savings') throw new BadRequestError('Caixinha só recebe transferência');
  return account;
};

// Cartão: fechamento e vencimento só valem lidos sob a trava, senão a compra usa dias que já mudaram.
export const withResolvedAccount = async <T>(
  userId: string,
  accountId: string | null | undefined,
  work: (account: Account) => Promise<T>
): Promise<T> => {
  const account = await resolveAccount(userId, accountId);
  if (account.type !== 'credit_card') return work(account);
  return cardLockRepository.withLock(account.id, async () =>
    work(await resolveAccount(userId, account.id))
  );
};

export const resolveAccountId = async (userId: string, accountId?: string | null) =>
  (await resolveAccount(userId, accountId)).id;

// Inclui cartão desativado: as compras antigas dele continuam nos períodos.
export const findCardIds = async (userId: string): Promise<Set<string>> => {
  const accounts = await accountRepository.findAllByUserId(userId);
  return cardIdsOf(accounts);
};
