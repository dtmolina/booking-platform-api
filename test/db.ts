import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

/** A Prisma client on the test database, for arranging and asserting data directly. */
export function testPrisma(): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL as string }),
  });
}

/** Empties every table except the migration history. */
export async function resetData(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE booking_event, booking, space_rate, space, refresh_token, password_token, staff_user CASCADE',
  );
}
