import { ConflictError, NotFoundError } from '@core/errors';
import type { FinancialPeriod } from '@infra/db/schema.types';
import { orderRangeUpdates } from '../helpers/reshape';
import { openOf } from '../helpers/timeline';
import type {
  DbTransaction,
  OpenTimeline,
  PeriodWindow,
  PlannedPeriod,
  SavedPeriod,
  TimelineEdit,
} from '../financial-period.types';
import { financialPeriodRepository } from '../repositories/financial-period.repository';
import { extendOverdue } from './extend-overdue.use-case';
import { rebucket } from './rebucket.use-case';

/** A linha do tempo lida sob a trava, já estendida para hoje, com o período aberto. */
export const readOpenTimeline = async (
  tx: DbTransaction,
  userId: string,
  today: Date
): Promise<OpenTimeline> => {
  await extendOverdue(tx, userId, today);
  const timeline = await financialPeriodRepository.findTimeline(userId, tx);
  const open = openOf(timeline);
  if (!open) throw new NotFoundError('Período aberto não encontrado');
  return { timeline, open };
};

const sameInstant = (a: Date | null, b: Date | null) => {
  if (!a || !b) return a === b;
  return a.getTime() === b.getTime();
};

const sameState = (stored: FinancialPeriod, planned: PlannedPeriod) =>
  sameInstant(stored.expectedEnd, planned.expectedEnd) &&
  sameInstant(stored.previousExpectedEnd, planned.previousExpectedEnd);

/**
 * Grava o trecho planejado: intervalos, períodos novos, estado de aberto, linhas recalculadas e
 * períodos que saem. Roda dentro da transação travada de quem planejou; erro desfaz tudo.
 */
export const reshapeTimeline = async (
  tx: DbTransaction,
  userId: string,
  timeline: FinancialPeriod[],
  edit: TimelineEdit
): Promise<SavedPeriod[]> => {
  const kept: PeriodWindow[] = [];
  for (const { id, startDate, endDate } of edit.periods) {
    if (id) kept.push({ id, startDate, endDate });
  }
  for (const window of orderRangeUpdates(timeline, kept)) {
    await financialPeriodRepository.setRange(tx, userId, window);
  }
  const created = await financialPeriodRepository.insertPeriods(
    tx,
    userId,
    edit.periods.filter(({ id }) => !id)
  );

  const planned = edit.periods.map((period): SavedPeriod => {
    let id = period.id;
    if (!id) id = created.find((c) => c.startDate.getTime() === period.startDate.getTime())!.id;
    return { ...period, id };
  });
  for (const period of planned) {
    const stored = timeline.find(({ id }) => id === period.id);
    if (stored && sameState(stored, period)) continue;
    if (!stored && !period.expectedEnd && !period.previousExpectedEnd) continue;
    const { expectedEnd, previousExpectedEnd } = period;
    await financialPeriodRepository.setOpenState(tx, userId, period.id, {
      expectedEnd,
      previousExpectedEnd,
    });
  }
  for (const id of edit.clearPreviousIds) {
    const stored = timeline.find((period) => period.id === id)!;
    await financialPeriodRepository.setOpenState(tx, userId, id, {
      expectedEnd: stored.expectedEnd,
      previousExpectedEnd: null,
    });
  }

  await rebucket(tx, userId, edit.sourceIds, planned);
  const open = planned.find(({ expectedEnd }) => expectedEnd)!;
  await financialPeriodRepository.moveNotifications(tx, userId, edit.dropIds, open.id);
  const deleted = await financialPeriodRepository.deleteEmptyPeriods(tx, userId, edit.dropIds);
  if (deleted !== edit.dropIds.length) {
    throw new ConflictError('O período mudou durante a operação. Tente de novo.');
  }
  return planned;
};
