import { createCompanySchema, updateCompanySchema } from '@modules/overtime/schemas/company.schema';

describe('company schemas hourlyRate', () => {
  it('accepts the maximum of 999999999 cents', () => {
    const parsed = createCompanySchema.safeParse({ name: 'Acme', hourlyRate: 999999999 });

    expect(parsed.success).toBe(true);
  });

  it('rejects a rate above the integer column limit on create', () => {
    const parsed = createCompanySchema.safeParse({ name: 'Acme', hourlyRate: 3000000000 });

    expect(parsed.success).toBe(false);
  });

  it('rejects a rate above the maximum on update', () => {
    const parsed = updateCompanySchema.safeParse({ hourlyRate: 1000000000 });

    expect(parsed.success).toBe(false);
  });
});
