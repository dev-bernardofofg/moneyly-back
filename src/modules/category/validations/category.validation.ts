import { categoryRepository } from '../repositories/category.repository';
import { ConflictError } from '@core/errors';
import { HttpError } from '@core/errors/http-error';

export const validateCategoryExists = async (name: string) => {
  const category = await categoryRepository.findByName(name);
  if (category) {
    throw new HttpError(400, 'Categoria já existe');
  }
};

export const validateCategoryExistsByUserId = async (id: string, userId: string) => {
  const category = await categoryRepository.findByIdAndUserId(id, userId);
  if (!category) {
    throw new HttpError(404, 'Categoria não encontrada');
  }
  return category;
};

export const validateCategoryIsNotInUse = async (id: string) => {
  const usage = await categoryRepository.countUsage(id);
  const blockers: string[] = [];
  if (usage.transactions > 0) blockers.push(`${usage.transactions} lançamento(s)`);
  if (usage.recurringTransactions > 0) {
    blockers.push(`${usage.recurringTransactions} recorrência(s)`);
  }
  if (usage.budgets > 0) blockers.push(`${usage.budgets} orçamento(s)`);
  if (blockers.length === 0) return;
  throw new ConflictError(
    `Não é possível excluir: a categoria tem ${blockers.join(', ')}. Mova ou remova antes de excluir.`
  );
};

export const validateCategoryIsNotGlobal = async (id: string, userId: string) => {
  const category = await categoryRepository.findByIdAndUserId(id, userId);
  if (category?.isGlobal) {
    throw new HttpError(400, 'Não é possível editar categorias globais');
  }
};

export const validateCategoryNameIsNotInUse = async (name: string, userId: string) => {
  const category = await categoryRepository.findByNameAndUserId(name, userId);
  if (category) {
    throw new HttpError(400, 'Categoria já existe');
  }
};

export const validateHideGlobalCategory = async (id: string, userId: string) => {
  const category = await categoryRepository.hideGlobalCategoryForUser(userId, id);
  if (!category) {
    throw new HttpError(400, 'Não é possível ocultar categorias globais');
  }
};
