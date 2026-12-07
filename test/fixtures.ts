import { seedSpaces } from '../prisma/seed-data';
import { PrismaClient } from '../src/generated/prisma/client';
import type { BookingStatus, DayBand, Session } from '../src/generated/prisma/enums';
import {
  IsoDate,
  addDays,
  dayOfWeek,
  sessionWindow,
  toDbDate,
  todayIn,
} from '../src/modules/venue/venue-time';

export const TZ = 'America/New_York';

/** Inserts the spec's four spaces and 36 rates; returns space ids by slug. */
export async function seedCatalogue(prisma: PrismaClient): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  for (const [i, s] of seedSpaces.entries()) {
    const space = await prisma.space.create({
      data: {
        slug: s.slug,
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
        sortOrder: i,
        rates: {
          create: (Object.entries(s.rates) as [Session, Record<DayBand, number>][]).flatMap(
            ([session, bands]) =>
              (Object.entries(bands) as [DayBand, number][]).map(([dayBand, dollars]) => ({
                session,
                dayBand,
                priceCents: dollars * 100,
              })),
          ),
        },
      },
    });
    ids[s.slug] = space.id;
  }
  return ids;
}

/** The first date on or after `today + minDaysAhead` with the given weekday (6 = Saturday). */
export function upcoming(weekday: number, minDaysAhead = 30, month?: number): IsoDate {
  let date = addDays(todayIn(TZ), minDaysAhead);
  while (dayOfWeek(date) !== weekday || (month && Number(date.slice(5, 7)) !== month)) {
    date = addDays(date, 1);
  }
  return date;
}

let counter = 0;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function testReference(): string {
  let n = counter++;
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += ALPHABET[n % ALPHABET.length];
    n = Math.floor(n / ALPHABET.length);
  }
  return `EV-${out}`;
}

/** Inserts a booking directly, bypassing the API, to arrange availability scenarios. */
export async function insertBooking(
  prisma: PrismaClient,
  spaceId: string,
  date: IsoDate,
  session: Session,
  status: BookingStatus = 'PENDING',
) {
  return prisma.booking.create({
    data: {
      reference: testReference(),
      spaceId,
      eventDate: toDbDate(date),
      session,
      ...sessionWindow(date, session, TZ),
      status,
      occasion: 'WEDDING',
      guests: 50,
      firstName: 'Sam',
      lastName: 'Rivera',
      email: 'sam.rivera@example.com',
      phone: '+00 7000 000001',
      spaceHireCents: 100000,
      taxCents: 10000,
      totalCents: 110000,
      depositCents: 27500,
      currency: 'USD',
    },
  });
}
