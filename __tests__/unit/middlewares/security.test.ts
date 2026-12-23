import { env } from '@core/config/env';
import { corsOptions } from '@core/middlewares/security';
import type { CorsCallback } from '@core/middlewares/security.types';

const askOrigin = (origin: string | undefined) => {
  const callback = jest.fn() as jest.MockedFunction<CorsCallback>;
  corsOptions.origin(origin, callback);
  return callback;
};

describe('corsOptions.origin', () => {
  const originalNodeEnv = env.NODE_ENV;
  const originalOrigins = env.ALLOWED_ORIGINS;

  beforeEach(() => {
    env.ALLOWED_ORIGINS = ['https://app.example.com'];
  });

  afterEach(() => {
    env.NODE_ENV = originalNodeEnv;
    env.ALLOWED_ORIGINS = originalOrigins;
  });

  it('allows an origin that is in the allow list', () => {
    expect(askOrigin('https://app.example.com')).toHaveBeenCalledWith(null, true);
  });

  it('rejects an origin that is not in the allow list', () => {
    const callback = askOrigin('https://evil.example.com');

    expect(callback).toHaveBeenCalledWith(expect.any(Error));
  });

  it('does not accept a look-alike origin by prefix', () => {
    const callback = askOrigin('https://app.example.com.evil.io');

    expect(callback).toHaveBeenCalledWith(expect.any(Error));
  });

  it('accepts requests without origin outside production', () => {
    env.NODE_ENV = 'development';

    expect(askOrigin(undefined)).toHaveBeenCalledWith(null, true);
  });

  it('rejects requests without origin in production', () => {
    env.NODE_ENV = 'production';

    const callback = askOrigin(undefined);

    expect(callback).toHaveBeenCalledWith(expect.any(Error));
  });
});
