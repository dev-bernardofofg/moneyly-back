import { BadRequestError } from '@core/errors';
import type { Account } from '@infra/db/schema.types';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { resolveAccount } from '@modules/account/use-cases/account.use-cases';
import { WRONG_ACCOUNT_TYPE } from '../transaction.constants';
import { isWeakStatementKey, requiredAccountType } from './statement-key';

// Extrato no cartão vira dívida de fatura; fatura na conta tira a compra do saldo.
export const assertAccountType = (
  account: Pick<Account, 'type'>,
  required: ReturnType<typeof requiredAccountType>
) => {
  if (required && account.type !== required) {
    throw new BadRequestError(WRONG_ACCOUNT_TYPE[required]);
  }
};

export const findStatementAccount = async (
  userId: string,
  accountKey: string,
  required: ReturnType<typeof requiredAccountType>,
  accountId?: string
) => {
  if (accountId) {
    const account = await resolveAccount(userId, accountId);
    assertAccountType(account, required);
    return account;
  }
  if (isWeakStatementKey(accountKey)) return null;
  const known = await accountRepository.findByStatementKey(userId, accountKey);
  // Chave gravada em conta do tipo errado por importação antiga: pede a escolha de novo.
  return known?.isActive && (!required || known.type === required) ? known : null;
};
