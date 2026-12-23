import { findWeakSecretProblem } from '@core/config/secret.util';

describe('findWeakSecretProblem', () => {
  it.each(['your-secret-key', 'Your-Secret-Key', 'secret', 'changeme', 'test-secret-key'])(
    'flags the placeholder %s',
    (secret) => {
      expect(findWeakSecretProblem(secret)).toBe('placeholder');
    }
  );

  it('flags a short secret', () => {
    expect(findWeakSecretProblem('a1b2c3d4e5f6')).toBe('short');
  });

  it('accepts a secret with at least 32 characters', () => {
    expect(findWeakSecretProblem('f'.repeat(32))).toBeNull();
  });
});
