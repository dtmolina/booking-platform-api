import { validateEnv } from './env';

const base = {
  WEB_ORIGIN: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://app:app@localhost:5432/booking',
};

describe('validateEnv', () => {
  it('applies defaults and coerces numbers', () => {
    const env = validateEnv({ ...base, PORT: '4100' });
    expect(env).toMatchObject({ NODE_ENV: 'development', PORT: 4100, LOG_LEVEL: 'info' });
  });

  it('rejects a missing required value without echoing values', () => {
    expect(() => validateEnv({ PORT: 'secret-looking-value' })).toThrow(/WEB_ORIGIN/);
    expect(() => validateEnv({ PORT: 'secret-looking-value' })).not.toThrow(/secret-looking-value/);
  });

  it('rejects an out-of-range port', () => {
    expect(() => validateEnv({ ...base, PORT: '70000' })).toThrow(/PORT/);
  });

  it('rejects a non-PostgreSQL database URL', () => {
    expect(() => validateEnv({ ...base, DATABASE_URL: 'mysql://x' })).toThrow(/DATABASE_URL/);
  });

  it('defaults the venue settings and validates the time zone', () => {
    expect(validateEnv(base)).toMatchObject({
      VENUE_TIMEZONE: 'America/New_York',
      CURRENCY: 'USD',
      TAX_RATE_BPS: 1000,
      DEPOSIT_RATE_BPS: 2500,
    });
    expect(() => validateEnv({ ...base, VENUE_TIMEZONE: 'Mars/Olympus' })).toThrow(
      /VENUE_TIMEZONE/,
    );
  });
});
