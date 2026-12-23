import { IMPORT_MAX_FILE_BASE64_LENGTH } from '@modules/transaction/transaction.constants';
import { previewImportSchema } from '@modules/transaction/schemas/transaction-import.schema';

const VERCEL_BODY_LIMIT_BYTES = 4_500_000;

describe('previewImportSchema file size', () => {
  it('accepts a file at the limit', () => {
    const file = 'A'.repeat(IMPORT_MAX_FILE_BASE64_LENGTH);

    expect(previewImportSchema.safeParse({ file }).success).toBe(true);
  });

  it('rejects a file above the limit with a message that states 3 MB', () => {
    const file = 'A'.repeat(IMPORT_MAX_FILE_BASE64_LENGTH + 1);

    const result = previewImportSchema.safeParse({ file });

    expect(result.success).toBe(false);
    expect(JSON.stringify(result)).toContain('3 MB');
  });

  it('keeps the whole JSON body under the platform request limit', () => {
    const body = JSON.stringify({
      file: 'A'.repeat(IMPORT_MAX_FILE_BASE64_LENGTH),
      accountId: '00000000-0000-4000-8000-000000000000',
    });

    expect(Buffer.byteLength(body)).toBeLessThan(VERCEL_BODY_LIMIT_BYTES);
  });
});
