import { spDayString, spMidnight } from '@core/helpers/dates';

import {
  accountRepository,
  billDueDateFor,
  billPaymentOutflowRepository,
  cardOpenBillRepository,
  closingDateOf,
  nearestDueDate,
  statementDueOf,
  withResolvedAccount,
} from '@modules/account';
import type { CardOpenBillValue } from '@modules/account';
import { isWeakStatementKey, requiredAccountType } from '../helpers/statement-key';
import { assertAccountType } from '../helpers/statement-account';
import { BadRequestError } from '@core/errors';
import type { Account, NewTransaction } from '@infra/db/schema.types';
import { logger } from '@core/lib/logger';
import { financialPeriodService } from '@modules/financial-period';
import { transferRepository } from '@modules/transfer';
import { registerImportedBillPayments } from './import-bill-payments.use-case';
import {
  assertSavingsMove,
  assertTransferLink,
  assertTransferTarget,
  convertToTransfer,
  moveToSavings,
} from './import-transfers.use-case';
import { recurringPaymentsOf } from './recurring-payments-of-rows.use-case';

import { carriedBillOf } from '../helpers/carried-bill';
import { confirmedPaymentRows, newPaymentRows } from '../helpers/payment-rows';
import { periodDateFor } from '../helpers/period-date';

import { transactionRepository } from '../repositories/transaction.repository';
import {
  LINK_NOT_IN_ACCOUNT_MESSAGE,
  SALARY_CHECKING_ONLY_MESSAGE,
} from '../transaction.constants';
import type { ConfirmImportInput, SalaryRecurrenceDay } from '../transaction.types';
import {
  validateCategoryExistsForUser,
  validateIncomeRecurrence,
} from '../validations/transaction.validation';

export const confirmTransactionImportUseCase = async (userId: string, input: ConfirmImportInput) =>
  withResolvedAccount(userId, input.accountId, (account) =>
    confirmImportOnAccount(userId, input, account)
  );

const confirmImportOnAccount = async (
  userId: string,
  { items, billPayments, billDueDate, billTotal, accountKey, from, through }: ConfirmImportInput,
  account: Account
) => {
  assertAccountType(account, requiredAccountType(accountKey, Boolean(billDueDate)));
  const transferItems = items.filter((item) => item.transferOf);
  const linkItems = items.filter((item) => !item.transferOf && item.duplicateOf);
  const savingsItems = items.filter(
    (item) => !item.transferOf && !item.duplicateOf && item.savingsAccountId
  );
  const transactionItems = items.filter(
    (item) => !item.transferOf && !item.duplicateOf && !item.savingsAccountId
  );
  const categoryIds = [...new Set(transactionItems.map((item) => item.categoryId!))];
  for (const categoryId of categoryIds) await validateCategoryExistsForUser(categoryId, userId);

  // Entrada marcada como salário: conta no período da ocorrência que ela paga. Vale para toda
  // linha, mesmo a que vira transferência ou confirma um lançamento: vínculo inválido nunca passa.
  const salaryById = new Map<string, SalaryRecurrenceDay>();
  const linkedItems = items.filter((item) => item.recurringTransactionId);
  if (linkedItems.length > 0 && account.type !== 'checking') {
    throw new BadRequestError(SALARY_CHECKING_ONLY_MESSAGE);
  }
  if (linkedItems.some((item) => item.type !== 'income')) {
    throw new BadRequestError('Só uma entrada pode ser o salário');
  }
  for (const item of linkedItems) {
    if (salaryById.has(item.recurringTransactionId!)) continue;
    const recurrence = await validateIncomeRecurrence(item.recurringTransactionId!, userId);
    salaryById.set(item.recurringTransactionId!, recurrence);
  }

  let statementDue: Date | null = null;
  if (billDueDate) statementDue = statementDueOf(account, billDueDate);

  // Um período por dia que o decide, não por linha: extratos têm dezenas de lançamentos no
  // mesmo dia (e numa fatura todas as compras fecham no mesmo dia).
  const periodByDay = new Map<string, string>();
  const rows: Omit<NewTransaction, 'id' | 'createdAt' | 'updatedAt'>[] = [];
  for (const item of transactionItems) {
    let salary: SalaryRecurrenceDay | null = null;
    let recurringTransactionId: string | null = null;
    if (item.recurringTransactionId) {
      recurringTransactionId = item.recurringTransactionId;
      salary = salaryById.get(recurringTransactionId)!;
    }
    // Linha de fatura em PDF conta no fechamento dela: a data pode ser a da compra parcelada.
    let periodDate: Date;
    if (statementDue)
      periodDate = closingDateOf(statementDue, account.closingDay!, account.dueDay!);
    else periodDate = periodDateFor(account, item.date, salary);
    const day = spDayString(periodDate);
    let periodId = periodByDay.get(day);
    if (!periodId) {
      periodId = await financialPeriodService.findOrCreatePeriodForDate(userId, periodDate);
      periodByDay.set(day, periodId);
    }
    let itemBillDue = statementDue;
    if (!billDueDate) itemBillDue = billDueDateFor(account, item.date);
    rows.push({
      userId,
      type: item.type,
      title: item.title,
      amount: item.amount,
      categoryId: item.categoryId!,
      description: null,
      date: item.date,
      periodId,
      billDueDate: itemBillDue,
      recurringTransactionId,
      externalId: item.externalId,
      accountId: account.id,
    });
  }

  // Tudo que depende de outra linha é conferido antes de abrir a transação: erro de validação
  // não pode deixar metade do arquivo gravada.
  const transferIds = new Set<string>();
  for (const item of transferItems) {
    if (transferIds.has(item.transferOf!)) {
      throw new BadRequestError(
        'Mais de uma linha aponta para a mesma outra ponta da transferência'
      );
    }
    transferIds.add(item.transferOf!);
    await assertTransferTarget(userId, account, { ...item, transferOf: item.transferOf! });
  }
  for (const item of savingsItems) {
    await assertSavingsMove(userId, account, { ...item, savingsAccountId: item.savingsAccountId! });
  }
  // O id pode ser de um lançamento ou de uma transferência digitada no app.
  const transferLinks = new Set<string>();
  const paymentRows = newPaymentRows(transactionItems, account.id);
  for (const item of linkItems) {
    const existing = await transactionRepository.findByIdAndUserId(item.duplicateOf!, userId);
    if (!existing) {
      await assertTransferLink(userId, account, { ...item, duplicateOf: item.duplicateOf! });
      transferLinks.add(item.externalId);
      continue;
    }
    if (existing.accountId !== account.id || existing.type !== item.type) {
      throw new BadRequestError(LINK_NOT_IN_ACCOUNT_MESSAGE);
    }
    paymentRows.push(...confirmedPaymentRows(item, existing));
  }

  // Conta paga adiantada: a saída fica ligada à recorrência, senão a previsão a contaria de novo.
  const payments = await recurringPaymentsOf(userId, account, paymentRows);
  for (const row of rows) {
    const recurrenceId = payments.get(row.externalId!);
    if (recurrenceId) row.recurringTransactionId = recurrenceId;
  }

  // DTEND futuro não pode marcar a conta como em dia além de hoje (nem vazar a ocorrência de
  // hoje para o passado coberto).
  const today = spMidnight(new Date());
  const capped = (date: Date) => (date > today ? today : date);
  let dueDate: Date | null = null;
  if (billDueDate != null) dueDate = billDueDate;

  let carriedBill: CardOpenBillValue[] = [];
  if (statementDue) {
    carriedBill = carriedBillOf(
      { userId, accountId: account.id, dueDate: statementDue, informedAt: capped(through) },
      billTotal,
      billPayments
    );
  }
  // Fatura só com saldo anterior não tem linha que crie o período dela.
  if (carriedBill.length > 0) {
    const closing = closingDateOf(statementDue!, account.closingDay!, account.dueDay!);
    await financialPeriodService.findOrCreatePeriodForDate(userId, closing);
  }

  // Sem notificação por linha: importar 80 lançamentos não pode virar 80 pushes.
  const { created, linked } = await transactionRepository.runInTransaction(async (tx) => {
    const inserted = await transactionRepository.createManyImported(rows, tx);

    // A fatura em PDF substitui o valor informado. O arquivo pode trazer o vencimento empurrado
    // (fim de semana), e o informado está no dia do cadastro do cartão.
    if (billDueDate && account.type === 'credit_card') {
      const key = {
        userId,
        accountId: account.id,
        dueDate: nearestDueDate(account.dueDay!, billDueDate),
      };
      await cardOpenBillRepository.replace([key], carriedBill, tx);
    }

    // Na fatura a linha é só o crédito do pagamento: o dinheiro sai quando vem o extrato da conta.
    if (account.type === 'checking') {
      await billPaymentOutflowRepository.createMany(
        billPayments
          .filter((payment) => payment.type === 'expense')
          .map(({ externalId, amount, date }) => ({
            userId,
            accountId: account.id,
            amount,
            date,
            externalId,
          })),
        tx
      );
    }

    for (const item of transferItems) {
      await convertToTransfer(userId, account, { ...item, transferOf: item.transferOf! }, tx);
    }

    for (const item of savingsItems) {
      await moveToSavings(
        userId,
        account,
        { ...item, savingsAccountId: item.savingsAccountId! },
        tx
      );
    }

    // Já lançada no app: a linha confirma o lançamento (id do arquivo + valor real), sem duplicar.
    let linkedCount = 0;
    for (const { duplicateOf, externalId, amount, type } of linkItems) {
      let wasLinked: boolean;
      if (transferLinks.has(externalId)) {
        wasLinked = await transferRepository.linkImported(
          duplicateOf!,
          userId,
          { type, externalId },
          tx
        );
      } else {
        wasLinked = await transactionRepository.linkImported(
          duplicateOf!,
          userId,
          // O título continua o que a pessoa escreveu no app, não o do extrato.
          { externalId, amount, titleEdited: true },
          tx
        );
      }
      if (!wasLinked) continue;
      linkedCount++;
      const recurrenceId = payments.get(duplicateOf!);
      if (recurrenceId) {
        await transactionRepository.linkToRecurrence(duplicateOf!, userId, recurrenceId, tx);
      }
    }

    await accountRepository.recordImport(
      account.id,
      userId,
      {
        statementKey: isWeakStatementKey(accountKey) ? undefined : accountKey,
        from: from ? capped(from) : null,
        through: capped(through),
        dueDate,
      },
      tx
    );
    return { created: inserted, linked: linkedCount };
  });

  // Depois do commit: leem as linhas recém-gravadas. Falha aqui não desfaz a importação.
  await financialPeriodService.settleRows(
    userId,
    created.map(({ id }) => id)
  );
  let billsPaid = 0;
  try {
    billsPaid = await registerImportedBillPayments(userId, account, billPayments);
  } catch (error) {
    logger.error('[transactions] marking imported bill payments failed', error as Error);
  }

  return {
    created: created.length,
    skipped: transactionItems.length - created.length,
    billsPaid,
    transfers: transferItems.length + savingsItems.length,
    linked,
  };
};
