/**
 * Unit tests for CategoryService
 */

import { categoryRepository } from '@modules/category/repositories/category.repository';
import { createCategoryUseCase } from '@modules/category/use-cases/create-category.use-case';
import { deleteCategoryUseCase } from '@modules/category/use-cases/delete-category.use-case';
import { listCategoriesUseCase } from '@modules/category/use-cases/list-categories.use-case';
import { listHiddenCategoriesUseCase } from '@modules/category/use-cases/list-hidden-categories.use-case';
import { showCategoryUseCase } from '@modules/category/use-cases/show-category.use-case';
import { userCategoryPreferencesRepository } from '@modules/category/repositories/user-category-preferences.repository';
import { updateCategoryUseCase } from '@modules/category/use-cases/update-category.use-case';
import {
  validateCategoryExistsByUserId,
  validateCategoryIsNotGlobal,
  validateCategoryIsNotInUse,
  validateCategoryNameAvailable,
  validateHideGlobalCategory,
} from '@modules/category/validations/category.validation';
import { validatePagination } from '@core/validations/pagination.validation';
import { NotFoundError } from '@core/errors';

// Mock dos módulos
jest.mock('@modules/category/repositories/category.repository');
jest.mock('@modules/category/repositories/user-category-preferences.repository');
jest.mock('@modules/category/validations/category.validation');
jest.mock('@core/validations/pagination.validation');

describe('CategoryService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createCategoryService', () => {
    const mockUserId = 'user-123';
    const mockCategoryName = 'Alimentação';

    const mockCreatedCategory = {
      id: 'cat-123',
      name: mockCategoryName,
      userId: mockUserId,
      icon: null,
      color: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it('creates a category successfully', async () => {
      (categoryRepository.create as jest.Mock).mockResolvedValue(mockCreatedCategory);

      const result = await createCategoryUseCase(mockCategoryName, mockUserId);

      expect(validateCategoryNameAvailable).toHaveBeenCalledWith(mockCategoryName, mockUserId);
      expect(categoryRepository.create).toHaveBeenCalledWith({
        name: mockCategoryName,
        userId: mockUserId,
      });
      expect(result).toEqual(mockCreatedCategory);
    });

    it('validates whether the category already exists before creating', async () => {
      (validateCategoryNameAvailable as jest.Mock).mockRejectedValue(
        new Error('Categoria já existe')
      );

      await expect(createCategoryUseCase(mockCategoryName, mockUserId)).rejects.toThrow(
        'Categoria já existe'
      );

      expect(categoryRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('getCategoriesService', () => {
    const mockUserId = 'user-123';
    const mockCategories = [
      { id: 'cat-1', name: 'Alimentação', userId: mockUserId },
      { id: 'cat-2', name: 'Transporte', userId: mockUserId },
      { id: 'cat-3', name: 'Lazer', userId: mockUserId },
    ];

    it('returns categories with pagination', async () => {
      const pagination = { page: 1, limit: 10 };
      const mockPaginatedResult = {
        data: mockCategories,
        pagination: {
          page: 1,
          limit: 10,
          total: 3,
          totalPages: 1,
          hasNext: false,
          hasPrev: false,
        },
      };

      (validatePagination as jest.Mock).mockResolvedValue(pagination);
      (categoryRepository.findByUserIdPaginated as jest.Mock).mockResolvedValue(
        mockPaginatedResult
      );

      const result = await listCategoriesUseCase(mockUserId, pagination);

      expect(validatePagination).toHaveBeenCalledWith(1, 10);
      expect(categoryRepository.findByUserIdPaginated).toHaveBeenCalledWith(mockUserId, pagination);
      expect(result).toEqual(mockPaginatedResult);
    });

    it('returns all categories without pagination when not specified', async () => {
      (validatePagination as jest.Mock).mockResolvedValue(null);
      (categoryRepository.findByUserId as jest.Mock).mockResolvedValue(mockCategories);

      const result = await listCategoriesUseCase(mockUserId, {});

      expect(categoryRepository.findByUserId).toHaveBeenCalledWith(mockUserId);
      expect(result).toEqual({
        data: mockCategories,
        pagination: {
          page: 1,
          limit: 3,
          total: 3,
          totalPages: 1,
          hasNext: false,
          hasPrev: false,
        },
      });
    });

    it('returns an empty structure when the user has no categories', async () => {
      (validatePagination as jest.Mock).mockResolvedValue(null);
      (categoryRepository.findByUserId as jest.Mock).mockResolvedValue([]);

      const result = await listCategoriesUseCase(mockUserId, {});

      expect(result).toEqual({
        data: [],
        pagination: {
          page: 1,
          limit: 0,
          total: 0,
          totalPages: 1,
          hasNext: false,
          hasPrev: false,
        },
      });
    });

    it('handles multi-page pagination', async () => {
      const pagination = { page: 2, limit: 10 };
      const mockPaginatedResult = {
        data: mockCategories.slice(0, 2),
        pagination: {
          page: 2,
          limit: 10,
          total: 25,
          totalPages: 3,
          hasNext: true,
          hasPrev: true,
        },
      };

      (validatePagination as jest.Mock).mockResolvedValue(pagination);
      (categoryRepository.findByUserIdPaginated as jest.Mock).mockResolvedValue(
        mockPaginatedResult
      );

      const result = await listCategoriesUseCase(mockUserId, pagination);

      expect(result.pagination.hasNext).toBe(true);
      expect(result.pagination.hasPrev).toBe(true);
      expect(result.pagination.page).toBe(2);
    });
  });

  describe('updateCategoryService', () => {
    const mockUserId = 'user-123';
    const mockCategoryId = 'cat-123';
    const mockNewName = 'Alimentação Atualizada';

    const mockUpdatedCategory = {
      id: mockCategoryId,
      name: mockNewName,
      userId: mockUserId,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it('updates a category successfully', async () => {
      (validateCategoryExistsByUserId as jest.Mock).mockResolvedValue(undefined);
      (validateCategoryIsNotGlobal as jest.Mock).mockResolvedValue(undefined);
      (validateCategoryNameAvailable as jest.Mock).mockResolvedValue(undefined);
      (categoryRepository.update as jest.Mock).mockResolvedValue(mockUpdatedCategory);

      const result = await updateCategoryUseCase(mockCategoryId, mockNewName, mockUserId);

      expect(validateCategoryExistsByUserId).toHaveBeenCalledWith(mockCategoryId, mockUserId);
      expect(validateCategoryIsNotGlobal).toHaveBeenCalledWith(mockCategoryId, mockUserId);
      expect(validateCategoryNameAvailable).toHaveBeenCalledWith(
        mockNewName,
        mockUserId,
        mockCategoryId
      );
      expect(categoryRepository.update).toHaveBeenCalledWith(mockCategoryId, mockUserId, {
        name: mockNewName,
        userId: mockUserId,
      });
      expect(result).toEqual(mockUpdatedCategory);
    });

    it('throws an error when the category does not exist', async () => {
      (validateCategoryExistsByUserId as jest.Mock).mockRejectedValue(
        new Error('Categoria não encontrada')
      );

      await expect(updateCategoryUseCase(mockCategoryId, mockNewName, mockUserId)).rejects.toThrow(
        'Categoria não encontrada'
      );

      expect(categoryRepository.update).not.toHaveBeenCalled();
    });

    it('throws an error when trying to update a global category', async () => {
      (validateCategoryExistsByUserId as jest.Mock).mockResolvedValue(undefined);
      (validateCategoryIsNotGlobal as jest.Mock).mockRejectedValue(
        new Error('Não é possível atualizar categoria global')
      );

      await expect(updateCategoryUseCase(mockCategoryId, mockNewName, mockUserId)).rejects.toThrow(
        'Não é possível atualizar categoria global'
      );

      expect(categoryRepository.update).not.toHaveBeenCalled();
    });

    it('throws an error when the new name is already in use', async () => {
      (validateCategoryExistsByUserId as jest.Mock).mockResolvedValue(undefined);
      (validateCategoryIsNotGlobal as jest.Mock).mockResolvedValue(undefined);
      (validateCategoryNameAvailable as jest.Mock).mockRejectedValue(
        new Error('Nome já está em uso')
      );

      await expect(updateCategoryUseCase(mockCategoryId, mockNewName, mockUserId)).rejects.toThrow(
        'Nome já está em uso'
      );

      expect(categoryRepository.update).not.toHaveBeenCalled();
    });
  });

  describe('deleteCategoryService', () => {
    const mockUserId = 'user-123';
    const mockCategoryId = 'cat-123';
    const ownCategory = { id: mockCategoryId, userId: mockUserId, isGlobal: false };
    const globalCategory = { id: 'global-cat-123', userId: null, isGlobal: true };

    it('deletes an own category that nothing references', async () => {
      (validateCategoryExistsByUserId as jest.Mock).mockResolvedValue(ownCategory);
      (validateCategoryIsNotInUse as jest.Mock).mockResolvedValue(undefined);
      (categoryRepository.delete as jest.Mock).mockResolvedValue([ownCategory]);

      const result = await deleteCategoryUseCase(mockCategoryId, mockUserId);

      expect(validateCategoryIsNotInUse).toHaveBeenCalledWith(mockCategoryId);
      expect(validateHideGlobalCategory).not.toHaveBeenCalled();
      expect(categoryRepository.delete).toHaveBeenCalledWith(mockCategoryId, mockUserId);
      expect(result).toEqual([ownCategory]);
    });

    it('does not delete an own category that is still in use', async () => {
      (validateCategoryExistsByUserId as jest.Mock).mockResolvedValue(ownCategory);
      (validateCategoryIsNotInUse as jest.Mock).mockRejectedValue(new Error('Categoria em uso'));

      await expect(deleteCategoryUseCase(mockCategoryId, mockUserId)).rejects.toThrow(
        'Categoria em uso'
      );

      expect(categoryRepository.delete).not.toHaveBeenCalled();
    });

    it('throws an error when the category does not exist', async () => {
      (validateCategoryExistsByUserId as jest.Mock).mockRejectedValue(
        new Error('Categoria não encontrada')
      );

      await expect(deleteCategoryUseCase(mockCategoryId, mockUserId)).rejects.toThrow(
        'Categoria não encontrada'
      );

      expect(categoryRepository.delete).not.toHaveBeenCalled();
    });

    it('only hides a global category, never deletes it', async () => {
      (validateCategoryExistsByUserId as jest.Mock).mockResolvedValue(globalCategory);
      (validateHideGlobalCategory as jest.Mock).mockResolvedValue(undefined);

      await deleteCategoryUseCase(globalCategory.id, mockUserId);

      expect(validateHideGlobalCategory).toHaveBeenCalledWith(globalCategory.id, mockUserId);
      expect(validateCategoryIsNotInUse).not.toHaveBeenCalled();
      expect(categoryRepository.delete).not.toHaveBeenCalled();
    });
  });

  describe('listHiddenCategoriesService', () => {
    it('lists the categories the user has hidden', async () => {
      const hidden = [{ id: 'cat-1', name: 'Lazer', userId: null, isGlobal: true }];
      (categoryRepository.findHiddenByUserId as jest.Mock).mockResolvedValue(hidden);

      const result = await listHiddenCategoriesUseCase('user-123');

      expect(categoryRepository.findHiddenByUserId).toHaveBeenCalledWith('user-123');
      expect(result).toEqual(hidden);
    });
  });

  describe('showCategoryService', () => {
    const category = { id: 'cat-1', name: 'Lazer', userId: null, isGlobal: true };

    it('shows a hidden global category again', async () => {
      (categoryRepository.findGlobalById as jest.Mock).mockResolvedValue(category);

      const result = await showCategoryUseCase('cat-1', 'user-123');

      expect(categoryRepository.findGlobalById).toHaveBeenCalledWith('cat-1');
      expect(userCategoryPreferencesRepository.delete).toHaveBeenCalledWith('user-123', 'cat-1');
      expect(result).toEqual(category);
    });

    it('refuses to show a category that is not global', async () => {
      (categoryRepository.findGlobalById as jest.Mock).mockResolvedValue(null);

      await expect(showCategoryUseCase('cat-1', 'user-123')).rejects.toThrow(NotFoundError);

      expect(userCategoryPreferencesRepository.delete).not.toHaveBeenCalled();
    });
  });
});
