import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import type { DayBand, Session } from '../src/generated/prisma/enums';
import { seedSpaces } from './seed-data';

/**
 * Idempotent seed: upserts the four sample spaces and their nine rates each.
 * Runs as the schema owner (MIGRATION_DATABASE_URL).
 */
async function main(): Promise<void> {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error('MIGRATION_DATABASE_URL is not set');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

  try {
    for (const [index, s] of seedSpaces.entries()) {
      const data = {
        name: s.name,
        kind: s.kind,
        summary: s.summary,
        description: s.description,
        maxCapacity: s.maxCapacity,
        areaSqm: s.areaSqm,
        layouts: s.layouts,
        inclusions: s.inclusions,
        seasonStartMonth: s.season?.[0] ?? null,
        seasonEndMonth: s.season?.[1] ?? null,
        sortOrder: index,
        active: true,
      };
      const space = await prisma.space.upsert({
        where: { slug: s.slug },
        create: { slug: s.slug, ...data },
        update: data,
      });

      for (const [session, bands] of Object.entries(s.rates) as [
        Session,
        Record<DayBand, number>,
      ][]) {
        for (const [dayBand, dollars] of Object.entries(bands) as [DayBand, number][]) {
          await prisma.spaceRate.upsert({
            where: { spaceId_session_dayBand: { spaceId: space.id, session, dayBand } },
            create: { spaceId: space.id, session, dayBand, priceCents: dollars * 100 },
            update: { priceCents: dollars * 100 },
          });
        }
      }
    }
    console.log(`Seeded ${seedSpaces.length} spaces with ${seedSpaces.length * 9} rates.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
