import { and, eq } from 'drizzle-orm';
import { db } from '@infra/db';
import { companies } from '@infra/db/schema';
import type { Company, NewCompany } from '@infra/db/schema.types';
import type { ICompanyRepository } from './ICompanyRepository';

export const companyRepository = {
  async create(data: Omit<NewCompany, 'id' | 'createdAt' | 'updatedAt'>): Promise<Company> {
    const [company] = await db.insert(companies).values(data).returning();
    if (!company) throw new Error('Falha ao criar empresa');
    return company;
  },

  async findByUserId(userId: string): Promise<Company[]> {
    return db
      .select()
      .from(companies)
      .where(and(eq(companies.userId, userId), eq(companies.isActive, true)));
  },

  async findByIdAndUserId(id: string, userId: string): Promise<Company | null> {
    const [company] = await db
      .select()
      .from(companies)
      .where(and(eq(companies.id, id), eq(companies.userId, userId)));
    if (!company) return null;
    return company;
  },

  async update(
    id: string,
    userId: string,
    data: Partial<Pick<NewCompany, 'name' | 'hourlyRate' | 'isActive'>>
  ): Promise<Company | null> {
    const [company] = await db
      .update(companies)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(companies.id, id), eq(companies.userId, userId)))
      .returning();
    if (!company) return null;
    return company;
  },

  async softDelete(id: string, userId: string): Promise<Company | null> {
    const [company] = await db
      .update(companies)
      .set({ isActive: false, updatedAt: new Date() })
      .where(and(eq(companies.id, id), eq(companies.userId, userId)))
      .returning();
    if (!company) return null;
    return company;
  },
} satisfies ICompanyRepository;

export type { ICompanyRepository };
