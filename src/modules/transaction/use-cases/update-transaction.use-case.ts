import { parseTransactionDate } from '@core/helpers/dates';
import { BadRequestError, NotFoundError } from '@core/errors';
import type { Transaction } from '@infra/db/schema.types';
import { accountRepository, billDueDateFor, resolveAccount } from '@modules/account';
import { financialPeriodService } from '@modules/financial-period';
import { isMonthlyIncome, recurringTransactionRepository } from '@modules/recurring-transaction';
import { periodDateFor } from '../helpers/period-date';
import { transactionRepository } from '../repositories/transaction.repository';
import { SALARY_CHECKING_ONLY_MESSAGE } from '../transaction.constants';
import type { SalaryRecurrenceDay, UpdateTransactionData } from '../transaction.types';
import {
  validateCategoryExistsForUser,
  validateIncomeRecurrence,
} from '../validations/transaction.validation';

export const updateTransactionUseCase = async (
  id: string,
  userId: string,
  updateData: UpdateTransactionData
) => {
  // Data, conta e vínculo de salário definem juntos o período (cartão usa o fechamento da fatura;
  // salário, a ocorrência que ele paga): mudar qualquer um recalcula com o valor atual dos outros.
  const linkChanged = updateData.recurringTransactionId !== undefined;
  const affectsPeriod = updateData.date || updateData.accountId || updateData.type || linkChanged;
  let existing: Transaction | null = null;
  if (affectsPeriod || updateData.title || updateData.categoryId) {
    existing = await transactionRepository.findByIdAndUserId(id, userId);
    if (!existing) throw new NotFoundError('Transação não encontrada');
  }
  // Reenviar a categoria que o lançamento já tem vale mesmo que ela esteja oculta.
  if (updateData.categoryId && updateData.categoryId !== existing?.categoryId) {
    await validateCategoryExistsForUser(updateData.categoryId, userId);
  }
  // O formulário do front apara as pontas: título do extrato cortado num espaço não foi editado.
  if (existing && updateData.title && updateData.title.trim() !== existing.title.trim()) {
    updateData.titleEdited = true;
  }

  let periodResolved = false;
  if (existing && affectsPeriod) {
    let type = existing.type;
    if (updateData.type) type = updateData.type;
    let link = existing.recurringTransactionId;
    if (updateData.recurringTransactionId !== undefined) link = updateData.recurringTransactionId;

    let salary: SalaryRecurrenceDay | null = null;
    if (updateData.recurringTransactionId) {
      if (type !== 'income') throw new BadRequestError('Só uma entrada pode ser o salário');
      salary = await validateIncomeRecurrence(updateData.recurringTransactionId, userId);
    } else if (link && type !== 'income' && existing.type === 'income') {
      // Salário que virou despesa: o vínculo não vale mais, e a projeção voltaria a esperar por ele.
      updateData.recurringTransactionId = null;
      link = null;
    } else if (link && type === 'income') {
      // Vínculo que já existia: recorrência apagada ou que não é salário não muda o período.
      const recurrence = await recurringTransactionRepository.findById(link, userId);
      if (recurrence && isMonthlyIncome(recurrence)) salary = recurrence;
    }

    // Conta atual pode estar desativada: editar só a data não pode falhar por isso.
    const account = updateData.accountId
      ? await resolveAccount(userId, updateData.accountId)
      : await accountRepository.findByIdAndUserId(existing.accountId, userId);
    if (!account) throw new NotFoundError('Conta não encontrada');
    // Resultado do update: vale também quando só a conta muda numa entrada que já era o salário.
    if (salary && account.type !== 'checking') {
      throw new BadRequestError(SALARY_CHECKING_ONLY_MESSAGE);
    }
    // Contrato: dia-semântica → instante canônico (meia-noite SP).
    const date = updateData.date ? parseTransactionDate(updateData.date) : existing.date;

    updateData.accountId = account.id;
    updateData.date = date;
    // O formulário sempre manda a data: sem mudança real o período gravado fica, senão um salário
    // cuja recorrência foi apagada voltaria ao período da própria data.
    const rebilled =
      date.getTime() !== existing.date.getTime() || account.id !== existing.accountId;
    // Só data ou conta trocam a fatura: a gravada não se deduz de novo da data da linha.
    if (rebilled) updateData.billDueDate = billDueDateFor(account, date);
    // No cartão o vínculo não muda o período, e recalcular pela data trocaria a fatura gravada.
    const relinked = link !== existing.recurringTransactionId && account.type !== 'credit_card';
    if (rebilled || relinked) {
      updateData.periodId = await financialPeriodService.findOrCreatePeriodForDate(
        userId,
        periodDateFor(account, date, salary)
      );
      periodResolved = true;
    }
  }

  const transaction = await transactionRepository.update(id, userId, updateData);

  if (!transaction) throw new NotFoundError('Transação não encontrada');
  if (periodResolved) await financialPeriodService.settleRows(userId, [transaction.id]);

  return transaction;
};
