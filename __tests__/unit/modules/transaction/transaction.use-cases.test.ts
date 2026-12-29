/**
 * Testes unitários para TransactionService
 */

import { spMidnight } from '@core/helpers/dates';
import { resolveAccount } from '@modules/account/use-cases/account.use-cases';
import { financialPeriodService } from '@modules/financial-period';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { createTransactionUseCase } from '@modules/transaction/use-cases/create-transaction.use-case';
import { updateTransactionUseCase } from '@modules/transaction/use-cases/update-transaction.use-case';
import { validateCategoryExistsForUser } from '@modules/transaction/validations/transaction.validation';
import { notifyTransactionCreated, processUserSpendingAlert } from '@modules/notification';

// Mock dos módulos
jest.mock('@modules/account/repositories/account.repository', () => ({
  accountRepository: {
    findByIdAndUserId: jest.fn().mockResolvedValue({ id: 'account-1', type: 'checking' }),
  },
}));
jest.mock('@modules/account/use-cases/account.use-cases', () => {
  const resolveAccount = jest.fn().mockResolvedValue({ id: 'account-1', type: 'checking' });
  return {
    resolveAccountId: jest.fn().mockResolvedValue('account-1'),
    resolveAccount,
    withResolvedAccount: jest.fn(
      async (userId: string, accountId: string, work: (account: unknown) => Promise<unknown>) =>
        work(await resolveAccount(userId, accountId))
    ),
  };
});
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/transaction/validations/transaction.validation');
jest.mock('@modules/notification');
jest.mock('@modules/financial-period', () => ({
  ensurePeriodExists: jest.fn((_req: unknown, _res: unknown, next: () => void) => next()),
  financialPeriodService: {
    findOrCreatePeriodForDate: jest.fn().mockResolvedValue('p1'),
    ensureCurrentPeriodExists: jest.fn().mockResolvedValue({ id: 'p1' }),
    settleRows: jest.fn(),
  },
}));

describe('TransactionService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createTransactionService', () => {
    const mockUserId = 'user-123';
    const mockTransactionData = {
      type: 'expense' as const,
      title: 'Almoço',
      amount: 45.5,
      category: 'cat-123',
      description: 'Restaurante X',
      date: new Date('2024-01-15'),
    };

    const mockCreatedTransaction = {
      id: 'trans-123',
      userId: mockUserId,
      type: 'expense',
      title: 'Almoço',
      amount: 45.5,
      categoryId: 'cat-123',
      description: 'Restaurante X',
      date: new Date('2024-01-15'),
      periodId: 'period-123',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it('creates a transaction successfully', async () => {
      (validateCategoryExistsForUser as jest.Mock).mockResolvedValue(undefined);
      (transactionRepository.createOnce as jest.Mock).mockResolvedValue(mockCreatedTransaction);

      const result = await createTransactionUseCase(mockUserId, mockTransactionData);

      expect(validateCategoryExistsForUser).toHaveBeenCalledWith(
        mockTransactionData.category,
        mockUserId
      );
      expect(transactionRepository.createOnce).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: mockUserId,
          type: mockTransactionData.type,
          title: mockTransactionData.title,
          amount: mockTransactionData.amount,
          categoryId: mockTransactionData.category,
          description: mockTransactionData.description,
        })
      );
      expect(result).toEqual(mockCreatedTransaction);
      expect(financialPeriodService.settleRows).toHaveBeenCalledWith(mockUserId, [
        mockCreatedTransaction.id,
      ]);
      expect(notifyTransactionCreated).toHaveBeenCalledWith(mockCreatedTransaction);
      expect(processUserSpendingAlert).not.toHaveBeenCalled();
    });

    it('notifies income without spending alert', async () => {
      const incomeData = { ...mockTransactionData, type: 'income' as const };
      const created = { ...mockCreatedTransaction, type: 'income' as const };
      (validateCategoryExistsForUser as jest.Mock).mockResolvedValue(undefined);
      (transactionRepository.createOnce as jest.Mock).mockResolvedValue(created);

      await createTransactionUseCase(mockUserId, incomeData);

      expect(notifyTransactionCreated).toHaveBeenCalledWith(created);
      expect(processUserSpendingAlert).not.toHaveBeenCalled();
    });

    it('stores the tags', async () => {
      (validateCategoryExistsForUser as jest.Mock).mockResolvedValue(undefined);
      (transactionRepository.createOnce as jest.Mock).mockResolvedValue(mockCreatedTransaction);

      await createTransactionUseCase(mockUserId, { ...mockTransactionData, tags: ['viagem'] });

      expect(transactionRepository.createOnce).toHaveBeenCalledWith(
        expect.objectContaining({ tags: ['viagem'] })
      );
    });

    it('still creates the transaction when notification fails', async () => {
      (validateCategoryExistsForUser as jest.Mock).mockResolvedValue(undefined);
      (transactionRepository.createOnce as jest.Mock).mockResolvedValue(mockCreatedTransaction);
      (notifyTransactionCreated as jest.Mock).mockRejectedValueOnce(new Error('push down'));

      const result = await createTransactionUseCase(mockUserId, mockTransactionData);

      expect(result).toEqual(mockCreatedTransaction);
    });

    it('creates a transaction with the current date when no date is provided', async () => {
      const dataWithoutDate = { ...mockTransactionData };
      delete (dataWithoutDate as Partial<typeof mockTransactionData>).date;

      (validateCategoryExistsForUser as jest.Mock).mockResolvedValue(undefined);
      (transactionRepository.createOnce as jest.Mock).mockResolvedValue(mockCreatedTransaction);

      await createTransactionUseCase(mockUserId, dataWithoutDate as any);

      expect(transactionRepository.createOnce).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: mockUserId,
          date: expect.any(Date),
        })
      );
    });

    it('stores the bill of a card purchase and uses the period its bill closes', async () => {
      (resolveAccount as jest.Mock).mockResolvedValueOnce({
        id: 'card-1',
        type: 'credit_card',
        closingDay: 25,
        dueDay: 5,
      });
      (transactionRepository.createOnce as jest.Mock).mockResolvedValue(mockCreatedTransaction);

      await createTransactionUseCase(mockUserId, {
        ...mockTransactionData,
        date: spMidnight('2026-10-04'),
      });

      expect(transactionRepository.createOnce).toHaveBeenCalledWith(
        expect.objectContaining({ billDueDate: spMidnight('2026-11-05') })
      );
      expect(financialPeriodService.findOrCreatePeriodForDate).toHaveBeenCalledWith(
        mockUserId,
        spMidnight('2026-10-25')
      );
    });

    it('stores no bill for a checking account purchase', async () => {
      (transactionRepository.createOnce as jest.Mock).mockResolvedValue(mockCreatedTransaction);

      await createTransactionUseCase(mockUserId, mockTransactionData);

      expect(transactionRepository.createOnce).toHaveBeenCalledWith(
        expect.objectContaining({ billDueDate: null })
      );
    });

    it('throws an error when the category does not exist', async () => {
      (validateCategoryExistsForUser as jest.Mock).mockRejectedValue(
        new Error('Categoria não encontrada')
      );

      await expect(createTransactionUseCase(mockUserId, mockTransactionData)).rejects.toThrow(
        'Categoria não encontrada'
      );

      expect(transactionRepository.createOnce).not.toHaveBeenCalled();
    });

    it('throws an error when the category does not belong to the user', async () => {
      (validateCategoryExistsForUser as jest.Mock).mockRejectedValue(
        new Error('Categoria não pertence ao usuário')
      );

      await expect(createTransactionUseCase(mockUserId, mockTransactionData)).rejects.toThrow(
        'Categoria não pertence ao usuário'
      );

      expect(transactionRepository.createOnce).not.toHaveBeenCalled();
    });

    describe('with an idempotency key', () => {
      const keyed = { ...mockTransactionData, idempotencyKey: 'key-1' };

      it('returns the stored row, without validating, settling or notifying, when the key was already used', async () => {
        (transactionRepository.findByIdempotencyKey as jest.Mock).mockResolvedValue(
          mockCreatedTransaction
        );

        const result = await createTransactionUseCase(mockUserId, keyed);

        expect(result).toEqual(mockCreatedTransaction);
        expect(transactionRepository.findByIdempotencyKey).toHaveBeenCalledWith(
          mockUserId,
          'key-1'
        );
        expect(validateCategoryExistsForUser).not.toHaveBeenCalled();
        expect(transactionRepository.createOnce).not.toHaveBeenCalled();
        expect(financialPeriodService.settleRows).not.toHaveBeenCalled();
        expect(notifyTransactionCreated).not.toHaveBeenCalled();
      });

      it('reads the winner, and does not settle or notify, when another request inserts first', async () => {
        (validateCategoryExistsForUser as jest.Mock).mockResolvedValue(undefined);
        (transactionRepository.findByIdempotencyKey as jest.Mock)
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(mockCreatedTransaction);
        (transactionRepository.createOnce as jest.Mock).mockResolvedValue(null);

        const result = await createTransactionUseCase(mockUserId, keyed);

        expect(result).toEqual(mockCreatedTransaction);
        expect(financialPeriodService.settleRows).not.toHaveBeenCalled();
        expect(notifyTransactionCreated).not.toHaveBeenCalled();
      });

      it('stores the key on the new row', async () => {
        (validateCategoryExistsForUser as jest.Mock).mockResolvedValue(undefined);
        (transactionRepository.findByIdempotencyKey as jest.Mock).mockResolvedValue(null);
        (transactionRepository.createOnce as jest.Mock).mockResolvedValue(mockCreatedTransaction);

        await createTransactionUseCase(mockUserId, keyed);

        expect(transactionRepository.createOnce).toHaveBeenCalledWith(
          expect.objectContaining({ idempotencyKey: 'key-1' })
        );
      });
    });
  });

  describe('updateTransactionService', () => {
    const mockTransactionId = 'trans-123';
    const mockUserId = 'user-123';

    const mockUpdatedTransaction = {
      id: mockTransactionId,
      userId: mockUserId,
      type: 'expense' as const,
      title: 'Jantar Atualizado',
      amount: 80.0,
      categoryId: 'cat-456',
      description: 'Restaurante Y',
      date: new Date('2024-01-20'),
      periodId: 'period-123',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it('updates a transaction successfully', async () => {
      const updateData = {
        title: 'Jantar Atualizado',
        amount: 80.0,
        categoryId: 'cat-456',
      };

      (validateCategoryExistsForUser as jest.Mock).mockResolvedValue(undefined);
      (transactionRepository.findByIdAndUserId as jest.Mock).mockResolvedValue({
        ...mockUpdatedTransaction,
        title: 'Jantar',
        categoryId: 'cat-123',
      });
      (transactionRepository.update as jest.Mock).mockResolvedValue(mockUpdatedTransaction);

      const result = await updateTransactionUseCase(mockTransactionId, mockUserId, updateData);

      expect(validateCategoryExistsForUser).toHaveBeenCalledWith(updateData.categoryId, mockUserId);
      expect(transactionRepository.update).toHaveBeenCalledWith(mockTransactionId, mockUserId, {
        ...updateData,
        titleEdited: true,
      });
      expect(result).toEqual(mockUpdatedTransaction);
    });

    it('updates a transaction without validating the category when it is unchanged', async () => {
      const updateData = {
        title: 'Título Atualizado',
        amount: 100.0,
      };

      (transactionRepository.findByIdAndUserId as jest.Mock).mockResolvedValue({
        title: 'Título Atualizado',
        accountId: 'account-1',
        date: new Date('2024-01-01T03:00:00Z'),
      });
      (transactionRepository.update as jest.Mock).mockResolvedValue(mockUpdatedTransaction);

      await updateTransactionUseCase(mockTransactionId, mockUserId, updateData);

      expect(validateCategoryExistsForUser).not.toHaveBeenCalled();
      expect(transactionRepository.update).toHaveBeenCalledWith(
        mockTransactionId,
        mockUserId,
        updateData
      );
    });

    it('throws an error when the transaction is not found', async () => {
      (transactionRepository.findByIdAndUserId as jest.Mock).mockResolvedValue(null);

      await expect(
        updateTransactionUseCase(mockTransactionId, mockUserId, {
          title: 'Novo Título',
        })
      ).rejects.toThrow('Transação não encontrada');
    });

    it('keeps the category the entry already has without checking it', async () => {
      (transactionRepository.findByIdAndUserId as jest.Mock).mockResolvedValue({
        categoryId: 'cat-hidden',
      });
      (transactionRepository.update as jest.Mock).mockResolvedValue(mockUpdatedTransaction);

      await updateTransactionUseCase(mockTransactionId, mockUserId, { categoryId: 'cat-hidden' });

      expect(validateCategoryExistsForUser).not.toHaveBeenCalled();
      expect(transactionRepository.update).toHaveBeenCalledWith(mockTransactionId, mockUserId, {
        categoryId: 'cat-hidden',
      });
    });

    it('checks a different category', async () => {
      (transactionRepository.findByIdAndUserId as jest.Mock).mockResolvedValue({
        categoryId: 'cat-hidden',
      });
      (validateCategoryExistsForUser as jest.Mock).mockRejectedValueOnce(
        new Error('Categoria não encontrada')
      );

      await expect(
        updateTransactionUseCase(mockTransactionId, mockUserId, { categoryId: 'cat-other' })
      ).rejects.toThrow('Categoria não encontrada');

      expect(validateCategoryExistsForUser).toHaveBeenCalledWith('cat-other', mockUserId);
      expect(transactionRepository.update).not.toHaveBeenCalled();
    });

    it('throws an error when the new category does not exist', async () => {
      (transactionRepository.findByIdAndUserId as jest.Mock).mockResolvedValue({
        categoryId: 'cat-123',
      });
      (validateCategoryExistsForUser as jest.Mock).mockRejectedValue(
        new Error('Categoria não encontrada')
      );

      await expect(
        updateTransactionUseCase(mockTransactionId, mockUserId, {
          categoryId: 'cat-invalid',
        })
      ).rejects.toThrow('Categoria não encontrada');

      expect(transactionRepository.update).not.toHaveBeenCalled();
    });

    it('applies timezone when the date is updated', async () => {
      const updateData = {
        date: new Date('2024-02-01T10:00:00Z'),
      };

      (transactionRepository.findByIdAndUserId as jest.Mock).mockResolvedValue({
        accountId: 'account-1',
        date: new Date('2024-01-01T03:00:00Z'),
      });
      (transactionRepository.update as jest.Mock).mockResolvedValue(mockUpdatedTransaction);

      await updateTransactionUseCase(mockTransactionId, mockUserId, updateData);

      expect(transactionRepository.update).toHaveBeenCalledWith(
        mockTransactionId,
        mockUserId,
        expect.objectContaining({
          date: expect.any(Date),
        })
      );
    });
  });
});
