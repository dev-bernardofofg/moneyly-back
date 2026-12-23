import { eq } from 'drizzle-orm';
import { logger } from '@core/lib/logger';
import { db } from './index';
import { categories } from './schema';

// Categorias globais padrão
export const globalCategories = [
  // Receitas
  { name: 'Salário' },
  { name: 'Freelance' },
  { name: 'Investimentos' },
  { name: 'Presentes' },
  { name: 'Outros' },

  // Despesas
  { name: 'Alimentação' },
  { name: 'Transporte' },
  { name: 'Moradia' },
  { name: 'Saúde' },
  { name: 'Educação' },
  { name: 'Lazer' },
  { name: 'Vestuário' },
  { name: 'Contas' },
  { name: 'Compras' },
  { name: 'Emergências' },
];

// Dois cadastros num banco vazio chegam aqui juntos: o índice único por nome deixa passar só um
// conjunto, e quem perde a corrida lê o que o outro gravou.
export async function insertGlobalCategories() {
  const categoriesToInsert = globalCategories.map((category) => ({
    ...category,
    isGlobal: true,
    userId: null,
  }));
  await db.insert(categories).values(categoriesToInsert).onConflictDoNothing();
  return db.select().from(categories).where(eq(categories.isGlobal, true));
}

export async function createGlobalCategories() {
  try {
    const existingCategories = await db
      .select()
      .from(categories)
      .where(eq(categories.isGlobal, true));

    if (existingCategories.length > 0) {
      logger.info('Categorias globais já existem, pulando criação', {
        count: existingCategories.length,
      });
      return existingCategories;
    }

    const insertedCategories = await insertGlobalCategories();

    logger.info('Categorias globais criadas', { count: insertedCategories.length });
    return insertedCategories;
  } catch (error) {
    logger.error('Erro ao criar categorias globais', error as Error);
    throw error;
  }
}

export function getGlobalCategories() {
  return globalCategories;
}
