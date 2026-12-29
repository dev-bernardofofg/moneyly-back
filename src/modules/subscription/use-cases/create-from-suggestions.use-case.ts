import { ConflictError } from '@core/errors';
import { spMidnightPlusDays, spParts } from '@core/helpers/dates';
import type { RecurringTransaction } from '@infra/db/schema.types';
import { resolveAccountId } from '@modules/account';
import { financialPeriodService } from '@modules/financial-period';
import {
  buildNewRecurrence,
  calcMonthsNeeded,
  matchRecurringPayments,
  PAYMENT_LOOKBACK_DAYS,
  recurringTransactionRepository,
} from '@modules/recurring-transaction';
import { transactionRepository } from '@modules/transaction';
import { validateBatchCategories } from '../helpers/batch-categories';
import { findRegisteredItem, findStoredBatch } from '../helpers/suggestion-batch';
import type { FromSuggestionItem } from '../subscription.types';

export const createFromSuggestionsUseCase = async (
  userId: string,
  items: FromSuggestionItem[]
): Promise<RecurringTransaction[]> => {
  const replay = await findStoredBatch(userId, items);
  if (replay) return replay;

  const existing = await recurringTransactionRepository.findByUserId(userId, true);
  const registered = findRegisteredItem(items, existing);
  if (registered) {
    // Um envio simultâneo do mesmo lote pode ter gravado entre a leitura das chaves e esta.
    const winners = await findStoredBatch(userId, items);
    if (winners) return winners;
    throw new ConflictError(`Já existe uma recorrente de "${registered.title}".`);
  }

  await validateBatchCategories(
    userId,
    items.map(({ categoryId }) => categoryId)
  );
  const accountIds = [...new Set(items.map(({ accountId }) => accountId))];
  await Promise.all(accountIds.map((id) => resolveAccountId(userId, id)));
  const defaultAccountId = await resolveAccountId(userId);

  const now = new Date();
  const { year, month, day } = spParts(now);
  const rows = await transactionRepository.findUnlinkedExpensesSince(
    userId,
    spMidnightPlusDays(year, month, day, -PAYMENT_LOOKBACK_DAYS)
  );

  // Antes da transação: é idempotente, e uma falha depois deixaria recorrentes gravadas com erro.
  const months = Math.max(...items.map(({ frequency }) => calcMonthsNeeded(frequency)));
  await financialPeriodService.createNextPeriods(userId, months);

  const results = await transactionRepository.runInTransaction(async (tx) => {
    const inserted: (RecurringTransaction | null)[] = [];
    for (const { key, lastDate, ...item } of items) {
      const data = buildNewRecurrence(
        userId,
        { ...item, startDate: lastDate, statementKey: key },
        now
      );
      const recurrence = await recurringTransactionRepository.createOnce(data, tx);
      inserted.push(recurrence);
    }

    const matches = matchRecurringPayments({
      rows,
      recurrences: inserted.filter((recurrence) => recurrence !== null),
      defaultAccountId,
      // Acabaram de passar por resolveAccountId: estão todas ativas.
      activeAccountIds: new Set(accountIds),
      paidKeys: new Set(),
    });
    for (const [rowId, recurrenceId] of matches) {
      await transactionRepository.linkToRecurrence(rowId, userId, recurrenceId, tx);
    }
    return inserted;
  });

  // null: outro envio com a mesma chave gravou primeiro. Lido fora da transação, já confirmada.
  return Promise.all(
    results.map(async (recurrence, index) => {
      if (recurrence) return recurrence;
      const winner = await recurringTransactionRepository.findByIdempotencyKey(
        userId,
        items[index]!.idempotencyKey
      );
      if (!winner) throw new Error('Falha ao criar transação recorrente');
      return winner;
    })
  );
};
