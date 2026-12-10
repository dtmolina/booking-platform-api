// Test environment for API tests. Values are local-only placeholders, not secrets.
// TEST_DATABASE_URL points at a throwaway database that the tests reset.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.WEB_ORIGIN = 'http://localhost:3000';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://booking_owner:booking_owner@localhost:5432/booking_test';
process.env.MAIL_TRANSPORT = 'memory';
process.env.JWT_ACCESS_SECRET = 'test-only-access-secret-not-used-anywhere-else-0000';
