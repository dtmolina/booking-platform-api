import { validateEnv } from './env';

describe('validateEnv', () => {
  it('applies defaults and coerces numbers', () => {
    const env = validateEnv({ WEB_ORIGIN: 'http://localhost:3000', PORT: '4100' });
    expect(env).toMatchObject({ NODE_ENV: 'development', PORT: 4100, LOG_LEVEL: 'info' });
  });

  it('rejects a missing required value without echoing values', () => {
    expect(() => validateEnv({ PORT: 'secret-looking-value' })).toThrow(/WEB_ORIGIN/);
    expect(() => validateEnv({ PORT: 'secret-looking-value' })).not.toThrow(/secret-looking-value/);
  });

  it('rejects an out-of-range port', () => {
    expect(() => validateEnv({ WEB_ORIGIN: 'http://localhost:3000', PORT: '70000' })).toThrow(
      /PORT/,
    );
  });
});
