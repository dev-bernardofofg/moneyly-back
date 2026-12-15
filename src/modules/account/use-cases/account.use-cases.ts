import { BadRequestError } from '@core/errors';
import { cardIdsOf } from '../helpers/card-ids';
import { accountRepository } from '../repositories/account.repository';
import { validateActiveAccount } from '../validations/account.validation';

/** Conta informada (validada) ou a padrão do usuário. Usado por todo caminho que cria transação. */
export const resolveAccount = async (userId: string, accountId?: string | null) => {
  if (!accountId) return accountRepository.ensureDefault(userId);
  const account = await validateActiveAccount(accountId, userId);
  if (account.type === 'savings') throw new BadRequestError('Caixinha só recebe transferência');
  return account;
};

export const resolveAccountId = async (userId: string, accountId?: string | null) =>
  (await resolveAccount(userId, accountId)).id;

// Inclui cartão desativado: as compras antigas dele continuam nos períodos.
export const findCardIds = async (userId: string): Promise<Set<string>> => {
  const accounts = await accountRepository.findAllByUserId(userId);
  return cardIdsOf(accounts);
};
