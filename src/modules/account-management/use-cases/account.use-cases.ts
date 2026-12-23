import { spMidnight } from '@core/helpers/dates';
import { BadRequestError, ConflictError } from '@core/errors';
import { cdiRateRepository, type CdiRate } from '@modules/market-rate';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { transferLegs } from '@modules/transfer/helpers/transfer-legs';
import { transferRepository } from '@modules/transfer/repositories/transfer.repository';
import { accountFreshness } from '@modules/account/helpers/freshness';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { DUPLICATE_ACCOUNT_NAME_MESSAGE } from '@modules/account/account.constants';
import { financialPeriodService } from '@modules/financial-period';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';
import { billPaymentOutflowRepository } from '@modules/account/repositories/bill-payment-outflow.repository';
import { cardLockRepository } from '@modules/account/repositories/card-lock.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import type { Account } from '@infra/db/schema.types';
import {
  validateActiveAccount,
  validateUniqueAccountName,
} from '@modules/account/validations/account.validation';
import type {
  AccountCreate,
  AccountUpdate,
} from '@modules/account/repositories/IAccountRepository';
import type {
  CreateAccountInput,
  SavingsYield,
  UpdateAccountInput,
} from '../account-management.types';
import { moveBillPayments } from '../helpers/move-bill-payments';
import { planOpenBillMove } from '../helpers/move-open-bills';
import { openBillOf } from '../helpers/open-bill';
import { applyBillingPeriods, planBillingPeriods } from '../helpers/reassign-billing-periods';
import { estimateSavingsYield } from '../helpers/savings-yield';

export const listAccountsUseCase = async (userId: string) => {
  await accountRepository.ensureDefault(userId);
  const [accounts, openBillRows] = await Promise.all([
    accountRepository.findActiveByUserId(userId),
    cardOpenBillRepository.findByUserId(userId),
  ]);

  const cutoffs = accounts.flatMap((account) =>
    account.type !== 'credit_card' && account.openingBalanceDate ? [account.openingBalanceDate] : []
  );
  const legs =
    cutoffs.length > 0
      ? (
          await transferRepository.findSince(
            userId,
            new Date(Math.min(...cutoffs.map((date) => date.getTime())))
          )
        ).flatMap(transferLegs)
      : [];

  const yieldAnchors = accounts.flatMap((account) =>
    account.type === 'savings' && account.cdiPercent && account.openingBalanceDate
      ? [account.openingBalanceDate]
      : []
  );
  let rates: CdiRate[] = [];
  if (yieldAnchors.length > 0) {
    const earliest = new Date(Math.min(...yieldAnchors.map((date) => date.getTime())));
    rates = await cdiRateRepository.findSince(earliest);
  }

  const today = spMidnight(new Date());

  // Saldo atual só com saldo inicial: sem ele não há de onde partir.
  return Promise.all(
    accounts.map(async (stored) => {
      const account = {
        ...stored,
        freshness: accountFreshness(
          stored.dataThrough,
          today,
          stored.type === 'credit_card' ? stored.closingDay : null
        ),
        openBill: openBillOf(stored, today, openBillRows),
      };
      const since = account.type === 'credit_card' ? null : account.openingBalanceDate;
      if (!since) {
        return { ...account, currentBalance: null, estimatedYield: null, yieldThrough: null };
      }
      const [transactionsNet, billPayments] = await Promise.all([
        transactionRepository.sumSignedSince(userId, account.id, since),
        billPaymentOutflowRepository.sumAfter(userId, account.id, since),
      ]);
      const accountLegs = legs.filter(
        (leg) => leg.accountId === account.id && leg.date.getTime() > since.getTime()
      );
      const transfersNet = accountLegs.reduce(
        (total, leg) => total + (leg.type === 'income' ? leg.amount : -leg.amount),
        0
      );

      let savingsYield: SavingsYield = { estimatedYield: null, yieldThrough: null };
      if (account.type === 'savings' && account.cdiPercent) {
        savingsYield = estimateSavingsYield({
          openingBalance: account.openingBalance,
          since,
          cdiPercent: account.cdiPercent,
          rates,
          legs: accountLegs,
        });
      }

      return {
        ...account,
        currentBalance: account.openingBalance + transactionsNet + transfersNet - billPayments,
        ...savingsYield,
      };
    })
  );
};

export const createAccountUseCase = async (userId: string, data: CreateAccountInput) => {
  await validateUniqueAccountName(userId, data.name);
  let creditLimit: number | null = null;
  if (data.type === 'credit_card' && data.creditLimit != null) creditLimit = data.creditLimit;

  const account: AccountCreate = {
    userId,
    name: data.name,
    type: data.type,
    closingDay: data.type === 'credit_card' ? data.closingDay : null,
    dueDay: data.type === 'credit_card' ? data.dueDay : null,
    creditLimit,
    isDefault: false,
    isActive: true,
  };
  if (data.type !== 'credit_card' && data.openingBalanceDate) {
    account.openingBalance = data.openingBalance == null ? 0 : data.openingBalance;
    account.openingBalanceDate = data.openingBalanceDate;
  }
  if (data.type === 'savings' && data.cdiPercent) account.cdiPercent = data.cdiPercent;
  const created = await accountRepository.create(account);
  if (!created) throw new ConflictError(DUPLICATE_ACCOUNT_NAME_MESSAGE);
  return created;
};

export const updateAccountUseCase = async (
  id: string,
  userId: string,
  data: UpdateAccountInput
) => {
  const { type } = await validateActiveAccount(id, userId);
  if (type !== 'credit_card') return updateAccount(id, userId, data);
  return cardLockRepository.withLock(id, () => updateAccount(id, userId, data));
};

// Com a trava do cartão, lê a conta de novo: compra, importação ou pagamento que a precedeu já gravou.
const updateAccount = async (id: string, userId: string, data: UpdateAccountInput) => {
  const account = await validateActiveAccount(id, userId);
  if (
    account.type !== 'credit_card' &&
    (data.closingDay !== undefined || data.dueDay !== undefined)
  ) {
    throw new BadRequestError('Só cartão tem fechamento e vencimento');
  }
  if (account.type !== 'credit_card' && data.creditLimit !== undefined) {
    throw new BadRequestError('Só cartão tem limite');
  }
  if (
    account.type === 'credit_card' &&
    (data.openingBalance !== undefined || data.openingBalanceDate !== undefined)
  ) {
    throw new BadRequestError('Cartão não tem saldo inicial');
  }
  if (account.type !== 'savings' && data.cdiPercent !== undefined) {
    throw new BadRequestError('Só caixinha tem rendimento');
  }
  if (
    data.openingBalance !== undefined &&
    !data.openingBalanceDate &&
    !account.openingBalanceDate
  ) {
    throw new BadRequestError('Informe a data do saldo');
  }
  if (data.name !== undefined) await validateUniqueAccountName(userId, data.name, id);

  const { openingBalance, openingBalanceDate, ...rest } = data;
  const changes: AccountUpdate = { ...rest };
  if (openingBalance !== undefined) changes.openingBalance = openingBalance;
  if (openingBalanceDate !== undefined) {
    changes.openingBalanceDate = openingBalanceDate;
    if (openingBalanceDate === null) changes.openingBalance = 0;
  }
  const dueDayChanged = data.dueDay !== undefined && data.dueDay !== account.dueDay;
  const billingChanged =
    (data.closingDay !== undefined && data.closingDay !== account.closingDay) || dueDayChanged;
  if (!billingChanged) return (await accountRepository.update(id, userId, changes))!;

  const card: Account = { ...account };
  if (data.closingDay !== undefined) card.closingDay = data.closingDay;
  if (data.dueDay !== undefined) card.dueDay = data.dueDay;
  // Períodos antes da transação: criá-los pega a trava da linha do tempo em outra conexão.
  const billing = await planBillingPeriods(userId, account, card);
  const openBills = await planOpenBillMove(userId, account, card);
  // Cartão e faturas mudam juntos: se cair no meio, o cartão fica com os dias antigos e repetir recalcula.
  const updated = await financialPeriodRepository.withTimelineLock(userId, async (tx) => {
    const saved = (await accountRepository.update(id, userId, changes, tx))!;
    await applyBillingPeriods(tx, userId, billing);
    await cardOpenBillRepository.replace(openBills.removed, openBills.added, tx);
    await moveBillPayments(tx, userId, account, saved);
    return saved;
  });
  await financialPeriodService.settleRows(userId, billing.rowIds);
  return updated;
};

export const deleteAccountUseCase = async (id: string, userId: string) => {
  const account = await validateActiveAccount(id, userId);
  if (account.isDefault) throw new BadRequestError('A conta padrão não pode ser removida');
  // Soft delete: transações antigas continuam apontando para a conta. Recorrências
  // seguem cobrando na conta padrão; senão cada execução falharia com conta inativa.
  await recurringTransactionRepository.moveToDefaultAccount(userId, id);
  return (await accountRepository.update(id, userId, { isActive: false }))!;
};
