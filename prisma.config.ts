import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Migrations and seeding use the owner role (MIGRATION_DATABASE_URL).
// The running API uses DATABASE_URL, a role without DDL rights.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env.MIGRATION_DATABASE_URL ?? '',
  },
});
