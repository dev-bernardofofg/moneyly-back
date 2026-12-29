/**
 * Unit tests for the recurring-transaction use-cases (modular structure).
 * Repositories and cross-module singletons are mocked via jest.mock on aliases.
 */

import { spMidnightOf } from '@core/helpers/dates';
import { occurrencesBetween } from '@modules/recurring-transaction/helpers/occurrences';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { createRecurringTransactionUseCase } from '@modules/recurring-transaction/use-cases/create-recurring-transaction.use-case';
import { processRecurringTransactions } from '@modules/recurring-transaction/use-cases/process-recurring-transactions.use-case';
import { reactivateRecurringTransactionUseCase } from '@modules/recurring-transaction/use-cases/reactivate-recurring-transaction.use-case';
import { updateRecurringTransactionUseCase } from '@modules/recurring-transaction/use-cases/update-recurring-transaction.use-case';
import { createTransactionUseCase } from '@modules/transaction';
import { financialPeriodService } from '@modules/financial-period';
import { validateCategoryExistsForUser } from '@modules/transaction/validations/transaction.validation';
import { HttpError } from '@core/errors/http-error';

jest.mock('@modules/recurring-transaction/repositories/recurring-transaction.repository');
jest.mock('@modules/transaction/validations/transaction.validation');
jest.mock('@modules/transaction', () => ({
  createTransactionUseCase: jest.fn(),
}));
jest.mock('@modules/financial-period', () => ({
  financialPeriodService: {
    createNextPeriods: jest.fn(),
  },
}));
jest.mock('@core/lib/logger', () => ({
  logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() },
}));

const mockedRepo = recurringTransactionRepository as jest.Mocked<
  typeof recurringTransactionRepository
>;
const mockedCreateTransaction = createTransactionUseCase as jest.Mock;
const mockedPeriodService = financialPeriodService as jest.Mocked<typeof financialPeriodService>;

const sp = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return spMidnightOf(y, m - 1, d);
};

const baseRecurring = {
  id: 'rec-1',
  userId: 'user-1',
  type: 'expense',
  title: 'Assinatura',
  amount: 2990,
  categoryId: 'cat-1',
  frequency: 'monthly',
  dayOfMonth: 10,
  dayOfWeek: null,
  startDate: new Date('2024-01-10'),
  nextExecution: new Date('2024-01-10'),
  isActive: true,
  description: null,
  totalInstallments: null,
  executedInstallments: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const input = {
  type: 'expense' as const,
  title: 'Assinatura',
  amount: 2990,
  categoryId: 'cat-1',
  frequency: 'monthly' as const,
};

const freezeAt = (iso: string) =>
  jest.useFakeTimers({
    now: new Date(iso),
    doNotFake: [
      'nextTick',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
      'queueMicrotask',
      'performance',
      'hrtime',
    ],
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockedPeriodService.createNextPeriods.mockResolvedValue([] as never);
  mockedRepo.createOnce.mockImplementation(
    async (data) => ({ ...baseRecurring, ...data }) as never
  );
});

afterEach(() => {
  jest.useRealTimers();
});

describe('recurring transaction use-cases', () => {
  describe('createRecurringTransactionUseCase', () => {
    it('checks that the category belongs to the user', async () => {
      mockedRepo.createOnce.mockResolvedValue(baseRecurring as never);

      await createRecurringTransactionUseCase('user-1', input);

      expect(validateCategoryExistsForUser).toHaveBeenCalledWith(input.categoryId, 'user-1');
    });

    describe('with an idempotency key', () => {
      const keyed = { ...input, idempotencyKey: 'key-1' };

      it('returns the stored recurrence without validating or extending periods again', async () => {
        mockedRepo.findByIdempotencyKey.mockResolvedValue(baseRecurring as never);

        const result = await createRecurringTransactionUseCase('user-1', keyed);

        expect(result).toEqual(baseRecurring);
        expect(validateCategoryExistsForUser).not.toHaveBeenCalled();
        expect(mockedRepo.createOnce).not.toHaveBeenCalled();
        expect(mockedPeriodService.createNextPeriods).not.toHaveBeenCalled();
      });

      it('reads the winner when another request with the same key inserts first', async () => {
        mockedRepo.findByIdempotencyKey
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(baseRecurring as never);
        mockedRepo.createOnce.mockResolvedValue(null);

        const result = await createRecurringTransactionUseCase('user-1', keyed);

        expect(result).toEqual(baseRecurring);
      });

      it('stores the key on the new row', async () => {
        mockedRepo.findByIdempotencyKey.mockResolvedValue(null);

        await createRecurringTransactionUseCase('user-1', keyed);

        expect(mockedRepo.createOnce).toHaveBeenCalledWith(
          expect.objectContaining({ idempotencyKey: 'key-1' })
        );
      });
    });

    it('does not create a recurrence for a category the user cannot use', async () => {
      jest
        .mocked(validateCategoryExistsForUser)
        .mockRejectedValueOnce(new HttpError(404, 'Categoria não encontrada'));

      await expect(createRecurringTransactionUseCase('user-1', input)).rejects.toMatchObject({
        status: 404,
      });

      expect(mockedRepo.createOnce).not.toHaveBeenCalled();
      expect(mockedPeriodService.createNextPeriods).not.toHaveBeenCalled();
    });

    it('persists the start day as the anchor of a yearly recurrence', async () => {
      freezeAt('2028-02-10T15:00:00Z');

      await createRecurringTransactionUseCase('user-1', {
        ...input,
        frequency: 'yearly',
        startDate: sp('2028-02-29'),
      });

      expect(mockedRepo.createOnce).toHaveBeenCalledWith(
        expect.objectContaining({ dayOfMonth: 29, nextExecution: sp('2028-02-29') })
      );
    });

    it('never creates transactions for an installment recurrence and keeps it active', async () => {
      freezeAt('2026-11-05T15:00:00Z');

      const result = await createRecurringTransactionUseCase('user-1', {
        ...input,
        totalInstallments: 3,
        startDate: sp('2026-09-10'),
      });

      expect(mockedPeriodService.createNextPeriods).toHaveBeenCalledWith('user-1', 3);
      expect(mockedCreateTransaction).not.toHaveBeenCalled();
      // Set e outubro já passaram; a terceira parcela ainda vem.
      expect(result).toMatchObject({
        executedInstallments: 2,
        isActive: true,
        nextExecution: sp('2026-11-10'),
      });
    });

    it('closes an installment recurrence whose installments all passed', async () => {
      freezeAt('2026-11-05T15:00:00Z');

      const result = await createRecurringTransactionUseCase('user-1', {
        ...input,
        totalInstallments: 2,
        startDate: sp('2026-08-10'),
      });

      expect(result).toMatchObject({
        executedInstallments: 2,
        isActive: false,
        nextExecution: sp('2026-10-10'),
      });
    });

    it('does not create a transaction for infinite recurring starting today or earlier', async () => {
      freezeAt('2026-11-05T15:00:00Z');

      const result = await createRecurringTransactionUseCase('user-1', {
        ...input,
        startDate: sp('2026-09-10'),
      });

      expect(mockedCreateTransaction).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        executedInstallments: 2,
        isActive: true,
        nextExecution: sp('2026-11-10'),
      });
    });

    it('leaves a recurrence starting today for the cron to advance', async () => {
      freezeAt('2026-11-05T15:00:00Z');

      const result = await createRecurringTransactionUseCase('user-1', {
        ...input,
        startDate: sp('2026-11-05'),
      });

      expect(mockedCreateTransaction).not.toHaveBeenCalled();
      expect(result).toMatchObject({ executedInstallments: 0, nextExecution: sp('2026-11-05') });
    });

    it('does not create a transaction for infinite recurring starting in the future', async () => {
      freezeAt('2026-11-05T15:00:00Z');

      const result = await createRecurringTransactionUseCase('user-1', {
        ...input,
        startDate: sp('2026-11-15'),
      });

      expect(mockedCreateTransaction).not.toHaveBeenCalled();
      expect(result).toMatchObject({ executedInstallments: 0, nextExecution: sp('2026-11-15') });
    });

    it('keeps occurrencesBetween and the cron in agreement about installments', async () => {
      freezeAt('2026-11-05T15:00:00Z');
      const created = await createRecurringTransactionUseCase('user-1', {
        ...input,
        totalInstallments: 3,
        startDate: sp('2026-09-10'),
      });
      const all = [sp('2026-09-10'), sp('2026-10-10'), sp('2026-11-10')];
      const window = (rec: typeof created) =>
        occurrencesBetween(rec as never, sp('2026-08-01'), sp('2027-06-01'));

      expect(window(created)).toEqual(all);

      freezeAt('2026-11-10T15:00:00Z');
      mockedRepo.findDueTransactions.mockResolvedValue([created] as never);
      mockedRepo.claimExecution.mockResolvedValue(true);
      await processRecurringTransactions();
      const [, nextExecution, advanced] = mockedRepo.claimExecution.mock.calls[0]!;
      const afterCron = {
        ...created,
        nextExecution,
        executedInstallments: created.executedInstallments + (advanced ?? 0),
      };

      expect(window(afterCron as never)).toEqual(all);
    });
  });

  describe('updateRecurringTransactionUseCase', () => {
    it('checks the new category when the update changes it', async () => {
      mockedRepo.findById.mockResolvedValue({ ...baseRecurring } as never);
      mockedRepo.update.mockResolvedValue(baseRecurring as never);

      await updateRecurringTransactionUseCase('rec-1', 'user-1', { categoryId: 'cat-2' });

      expect(validateCategoryExistsForUser).toHaveBeenCalledWith('cat-2', 'user-1');
    });

    it('does not update a recurrence to a category the user cannot use', async () => {
      mockedRepo.findById.mockResolvedValue({ ...baseRecurring } as never);
      jest
        .mocked(validateCategoryExistsForUser)
        .mockRejectedValueOnce(new HttpError(404, 'Categoria não encontrada'));

      await expect(
        updateRecurringTransactionUseCase('rec-1', 'user-1', { categoryId: 'foreign-cat' })
      ).rejects.toMatchObject({ status: 404 });

      expect(mockedRepo.update).not.toHaveBeenCalled();
    });

    it('keeps the category the entry already has without checking it', async () => {
      mockedRepo.findById.mockResolvedValue({
        ...baseRecurring,
        categoryId: 'cat-hidden',
      } as never);
      mockedRepo.update.mockResolvedValue(baseRecurring as never);

      await updateRecurringTransactionUseCase('rec-1', 'user-1', { categoryId: 'cat-hidden' });

      expect(validateCategoryExistsForUser).not.toHaveBeenCalled();
      expect(mockedRepo.update).toHaveBeenCalledWith('rec-1', 'user-1', {
        categoryId: 'cat-hidden',
      });
    });

    it('checks a different category', async () => {
      mockedRepo.findById.mockResolvedValue({
        ...baseRecurring,
        categoryId: 'cat-hidden',
      } as never);
      jest
        .mocked(validateCategoryExistsForUser)
        .mockRejectedValueOnce(new HttpError(404, 'Categoria não encontrada'));

      await expect(
        updateRecurringTransactionUseCase('rec-1', 'user-1', { categoryId: 'cat-other' })
      ).rejects.toMatchObject({ status: 404 });

      expect(validateCategoryExistsForUser).toHaveBeenCalledWith('cat-other', 'user-1');
      expect(mockedRepo.update).not.toHaveBeenCalled();
    });

    it('skips the category check when the update does not touch it', async () => {
      mockedRepo.findById.mockResolvedValue({ ...baseRecurring } as never);
      mockedRepo.update.mockResolvedValue(baseRecurring as never);

      await updateRecurringTransactionUseCase('rec-1', 'user-1', { title: 'Novo título' });

      expect(validateCategoryExistsForUser).not.toHaveBeenCalled();
    });

    it('returns null when the recurring transaction is not found', async () => {
      mockedRepo.findById.mockResolvedValue(null);

      const result = await updateRecurringTransactionUseCase('rec-x', 'user-1', { title: 'Novo' });

      expect(result).toBeNull();
      expect(mockedRepo.update).not.toHaveBeenCalled();
    });

    it('rejects editing an installment recurring already concluded', async () => {
      mockedRepo.findById.mockResolvedValue({
        ...baseRecurring,
        totalInstallments: 3,
        executedInstallments: 3,
        isActive: false,
      } as never);

      await expect(
        updateRecurringTransactionUseCase('rec-1', 'user-1', { title: 'Novo' })
      ).rejects.toThrow('Recorrência parcelada já concluída não pode ser editada');

      expect(mockedRepo.update).not.toHaveBeenCalled();
    });

    it('recalculates nextExecution when the frequency changes', async () => {
      freezeAt('2024-01-05T15:00:00Z');
      mockedRepo.findById.mockResolvedValue(baseRecurring as never);
      mockedRepo.update.mockResolvedValue(baseRecurring as never);

      await updateRecurringTransactionUseCase('rec-1', 'user-1', {
        frequency: 'weekly',
        dayOfWeek: 1,
      });

      expect(mockedRepo.update).toHaveBeenCalledWith(
        'rec-1',
        'user-1',
        expect.objectContaining({ frequency: 'weekly', nextExecution: sp('2024-01-15') }),
        baseRecurring.nextExecution
      );
    });

    it('starts an edited day from the future start date', async () => {
      freezeAt('2026-12-23T15:00:00Z');
      const future = {
        ...baseRecurring,
        startDate: sp('2027-03-01'),
        nextExecution: sp('2027-03-01'),
      };
      mockedRepo.findById.mockResolvedValue(future as never);
      mockedRepo.update.mockResolvedValue(future as never);

      await updateRecurringTransactionUseCase('rec-1', 'user-1', { dayOfMonth: 10 });

      expect(mockedRepo.update).toHaveBeenCalledWith(
        'rec-1',
        'user-1',
        expect.objectContaining({ nextExecution: sp('2027-03-10') }),
        sp('2027-03-01')
      );
    });

    it('counts the occurrence that is due today when the day changes', async () => {
      freezeAt('2026-12-10T08:30:00Z');
      const pending = {
        ...baseRecurring,
        totalInstallments: 12,
        executedInstallments: 4,
        nextExecution: sp('2026-12-10'),
        startDate: sp('2026-08-10'),
      };
      mockedRepo.findById.mockResolvedValue(pending as never);
      mockedRepo.update.mockResolvedValue(pending as never);

      await updateRecurringTransactionUseCase('rec-1', 'user-1', { dayOfMonth: 5 });

      expect(mockedRepo.update).toHaveBeenCalledWith(
        'rec-1',
        'user-1',
        expect.objectContaining({ nextExecution: sp('2027-01-05'), executedInstallments: 5 }),
        sp('2026-12-10')
      );
    });

    it('deactivates when the pending occurrence was the last installment', async () => {
      freezeAt('2026-12-10T08:30:00Z');
      const last = {
        ...baseRecurring,
        totalInstallments: 5,
        executedInstallments: 4,
        nextExecution: sp('2026-12-10'),
        startDate: sp('2026-08-10'),
      };
      mockedRepo.findById.mockResolvedValue(last as never);
      mockedRepo.update.mockResolvedValue(last as never);

      await updateRecurringTransactionUseCase('rec-1', 'user-1', { dayOfMonth: 5 });

      expect(mockedRepo.update).toHaveBeenCalledWith(
        'rec-1',
        'user-1',
        expect.objectContaining({ executedInstallments: 5, isActive: false }),
        sp('2026-12-10')
      );
    });

    it('keeps the executed count when the occurrence is still ahead', async () => {
      freezeAt('2026-12-08T15:00:00Z');
      const ahead = {
        ...baseRecurring,
        totalInstallments: 12,
        executedInstallments: 4,
        nextExecution: sp('2026-12-10'),
        startDate: sp('2026-08-10'),
      };
      mockedRepo.findById.mockResolvedValue(ahead as never);
      mockedRepo.update.mockResolvedValue(ahead as never);

      await updateRecurringTransactionUseCase('rec-1', 'user-1', { dayOfMonth: 5 });

      const payload = mockedRepo.update.mock.calls[0]![2];
      expect(payload.executedInstallments).toBeUndefined();
    });

    it('does not consume occurrences of an inactive recurrence', async () => {
      freezeAt('2026-12-10T08:30:00Z');
      const inactive = { ...baseRecurring, isActive: false, nextExecution: sp('2026-06-10') };
      mockedRepo.findById.mockResolvedValue(inactive as never);
      mockedRepo.update.mockResolvedValue(inactive as never);

      await updateRecurringTransactionUseCase('rec-1', 'user-1', { dayOfMonth: 5 });

      const payload = mockedRepo.update.mock.calls[0]![2];
      expect(payload.executedInstallments).toBeUndefined();
    });

    it('answers 409 when the schedule changed after the read', async () => {
      freezeAt('2026-12-10T08:30:00Z');
      mockedRepo.findById.mockResolvedValue({
        ...baseRecurring,
        nextExecution: sp('2026-12-10'),
      } as never);
      mockedRepo.update.mockResolvedValue(null);

      await expect(
        updateRecurringTransactionUseCase('rec-1', 'user-1', { dayOfMonth: 5 })
      ).rejects.toMatchObject({ status: 409 });
    });

    it('does not touch nextExecution when neither frequency nor day changes', async () => {
      mockedRepo.findById.mockResolvedValue(baseRecurring as never);
      mockedRepo.update.mockResolvedValue(baseRecurring as never);

      await updateRecurringTransactionUseCase('rec-1', 'user-1', { title: 'Renomeada' });

      expect(mockedRepo.update).toHaveBeenCalledWith('rec-1', 'user-1', {
        title: 'Renomeada',
      });
    });
  });

  describe('reactivateRecurringTransactionUseCase', () => {
    it('refuses to reactivate an installment recurrence that already concluded', async () => {
      mockedRepo.findById.mockResolvedValue({
        ...baseRecurring,
        totalInstallments: 12,
        executedInstallments: 12,
        isActive: false,
      } as never);

      await expect(reactivateRecurringTransactionUseCase('rec-1', 'user-1')).rejects.toMatchObject({
        status: 409,
      });

      expect(mockedRepo.reactivate).not.toHaveBeenCalled();
    });

    it('reactivates an installment recurrence that still has installments', async () => {
      freezeAt('2026-12-23T15:00:00Z');
      mockedRepo.findById.mockResolvedValue({
        ...baseRecurring,
        totalInstallments: 12,
        executedInstallments: 5,
        isActive: false,
      } as never);
      mockedRepo.reactivate.mockResolvedValue(baseRecurring as never);

      await reactivateRecurringTransactionUseCase('rec-1', 'user-1');

      expect(mockedRepo.reactivate).toHaveBeenCalledWith('rec-1', 'user-1', sp('2027-01-10'));
    });

    it('restarts from the future start date', async () => {
      freezeAt('2026-12-23T15:00:00Z');
      mockedRepo.findById.mockResolvedValue({
        ...baseRecurring,
        startDate: sp('2027-03-01'),
        isActive: false,
      } as never);
      mockedRepo.reactivate.mockResolvedValue(baseRecurring as never);

      await reactivateRecurringTransactionUseCase('rec-1', 'user-1');

      expect(mockedRepo.reactivate).toHaveBeenCalledWith('rec-1', 'user-1', sp('2027-03-10'));
    });
  });

  describe('processRecurringTransactions', () => {
    it('only advances the schedule, without creating transactions', async () => {
      freezeAt('2026-02-10T15:00:00Z');
      const due = { ...baseRecurring, nextExecution: sp('2026-02-10') };
      mockedRepo.findDueTransactions.mockResolvedValue([due] as never);
      mockedRepo.claimExecution.mockResolvedValue(true);

      await processRecurringTransactions();

      expect(mockedRepo.claimExecution).toHaveBeenCalledWith(due, sp('2026-03-10'), 1);
      expect(mockedCreateTransaction).not.toHaveBeenCalled();
    });

    it('skips an execution another run already claimed', async () => {
      freezeAt('2026-02-10T15:00:00Z');
      const due = { ...baseRecurring, nextExecution: sp('2026-02-10') };
      mockedRepo.findDueTransactions.mockResolvedValue([due] as never);
      mockedRepo.claimExecution.mockResolvedValue(false);

      await processRecurringTransactions();

      expect(mockedRepo.claimExecution).toHaveBeenCalledTimes(1);
      expect(mockedCreateTransaction).not.toHaveBeenCalled();
    });

    it('catches up missed occurrences counting each one as an installment', async () => {
      freezeAt('2026-04-12T15:00:00Z');
      const due = {
        ...baseRecurring,
        totalInstallments: 6,
        executedInstallments: 1,
        nextExecution: sp('2026-02-10'),
      };
      mockedRepo.findDueTransactions.mockResolvedValue([due] as never);
      mockedRepo.claimExecution.mockResolvedValue(true);

      await processRecurringTransactions();

      // fev, mar e abr passaram sem o cron rodar.
      expect(mockedRepo.claimExecution).toHaveBeenCalledWith(due, sp('2026-05-10'), 3);
    });

    it('never advances past the last installment', async () => {
      freezeAt('2026-06-12T15:00:00Z');
      const due = {
        ...baseRecurring,
        totalInstallments: 3,
        executedInstallments: 1,
        nextExecution: sp('2026-02-10'),
      };
      mockedRepo.findDueTransactions.mockResolvedValue([due] as never);
      mockedRepo.claimExecution.mockResolvedValue(true);

      await processRecurringTransactions();

      expect(mockedRepo.claimExecution).toHaveBeenCalledWith(due, sp('2026-04-10'), 2);
    });

    it('keeps going when one recurrence fails', async () => {
      freezeAt('2026-02-10T15:00:00Z');
      const first = { ...baseRecurring, id: 'rec-fail', nextExecution: sp('2026-02-10') };
      const second = { ...baseRecurring, id: 'rec-ok', nextExecution: sp('2026-02-10') };
      mockedRepo.findDueTransactions.mockResolvedValue([first, second] as never);
      mockedRepo.claimExecution
        .mockRejectedValueOnce(new Error('boom'))
        .mockResolvedValueOnce(true);

      await processRecurringTransactions();

      expect(mockedRepo.claimExecution).toHaveBeenCalledTimes(2);
    });
  });
});
