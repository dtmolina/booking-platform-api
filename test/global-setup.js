// Recreates the throwaway test database and applies every migration from empty,
// so each run also proves the migration history works on a fresh database.
const { execSync } = require('node:child_process');
const { Client } = require('pg');

module.exports = async function globalSetup() {
  require('./setup-env');
  const url = new URL(process.env.DATABASE_URL);
  const dbName = decodeURIComponent(url.pathname.slice(1));
  // Guard: only ever drop a database whose name marks it as a test database.
  if (!/^[a-z0-9_]+_test$/.test(dbName)) {
    throw new Error(`Refusing to recreate "${dbName}": test database names must end in _test`);
  }
  const admin = new URL(url);
  admin.pathname = '/postgres';

  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  await client.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await client.query(`CREATE DATABASE "${dbName}"`);
  await client.end();

  execSync('npx prisma migrate deploy', {
    stdio: 'ignore',
    env: { ...process.env, MIGRATION_DATABASE_URL: process.env.DATABASE_URL },
  });
};
