import { PrismaClient } from '../src/generated/prisma/client';
import type { Session } from '../src/generated/prisma/enums';
import { violatedConstraint } from '../src/prisma/prisma-errors';
import { resetData, testPrisma } from './db';

/**
 * Proves the database itself enforces the booking rules from the requirements,
 * independent of any service code.
 */
describe('database constraints', () => {
  let prisma: PrismaClient;
  let hall: string;
  let library: string;
  let seq = 0;

  const ref = () => `EV-${'ABCDEFGHJK'[Math.floor(seq / 10) % 10]}${'ABCDEFGHJK'[seq++ % 10]}2345`;

  // Session times for a date in UTC; the real service converts from the venue time zone.
  function times(date: string, session: Session): { startsAt: Date; endsAt: Date } {
    const d = new Date(`${date}T00:00:00Z`).getTime();
    const h = 3600_000;
    if (session === 'DAYTIME')
      return { startsAt: new Date(d + 9 * h), endsAt: new Date(d + 17 * h) };
    if (session === 'EVENING')
      return { startsAt: new Date(d + 18 * h), endsAt: new Date(d + 25 * h) };
    return { startsAt: new Date(d + 9 * h), endsAt: new Date(d + 25 * h) };
  }

  function booking(
    spaceId: string,
    date: string,
    session: Session,
    status: 'PENDING' | 'CONFIRMED' | 'DECLINED' | 'CANCELLED' = 'PENDING',
    overrides: Record<string, unknown> = {},
  ) {
    return prisma.booking.create({
      data: {
        reference: ref(),
        spaceId,
        eventDate: new Date(`${date}T00:00:00Z`),
        session,
        ...times(date, session),
        status,
        occasion: 'WEDDING',
        guests: 100,
        firstName: 'Alex',
        lastName: 'Morgan',
        email: 'alex.morgan@example.com',
        phone: '+00 7000 000000',
        spaceHireCents: 480000,
        taxCents: 48000,
        totalCents: 528000,
        depositCents: 132000,
        currency: 'USD',
        ...overrides,
      },
    });
  }

  async function expectConstraint(promise: Promise<unknown>, name: string): Promise<void> {
    const error = await promise.then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeDefined();
    expect(violatedConstraint(error)).toBe(name);
  }

  beforeAll(() => {
    prisma = testPrisma();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await resetData(prisma);
    const base = { kind: 'INDOOR' as const, summary: 's', description: 'd' };
    hall = (
      await prisma.space.create({ data: { ...base, slug: 'hall', name: 'Hall', maxCapacity: 220 } })
    ).id;
    library = (
      await prisma.space.create({
        data: { ...base, slug: 'library', name: 'Library', maxCapacity: 60 },
      })
    ).id;
  });

  describe('one active booking per space and time', () => {
    it('rejects a second pending request for the same slot', async () => {
      await booking(hall, '2027-06-12', 'EVENING');
      await expectConstraint(booking(hall, '2027-06-12', 'EVENING'), 'booking_no_overlap');
    });

    it('treats full day as overlapping daytime and evening', async () => {
      await booking(hall, '2027-06-12', 'FULL_DAY');
      await expectConstraint(booking(hall, '2027-06-12', 'DAYTIME'), 'booking_no_overlap');
      await expectConstraint(booking(hall, '2027-06-12', 'EVENING'), 'booking_no_overlap');
    });

    it('allows daytime and evening in the same space on the same date', async () => {
      await booking(hall, '2027-06-12', 'DAYTIME');
      await expect(booking(hall, '2027-06-12', 'EVENING')).resolves.toBeDefined();
    });

    it('does not let an evening that ends after midnight block the next daytime', async () => {
      await booking(hall, '2027-06-12', 'EVENING');
      await expect(booking(hall, '2027-06-13', 'DAYTIME')).resolves.toBeDefined();
    });

    it('frees the slot once a booking is declined or cancelled', async () => {
      await booking(hall, '2027-06-12', 'EVENING', 'DECLINED');
      await booking(hall, '2027-06-12', 'EVENING', 'CANCELLED');
      await expect(booking(hall, '2027-06-12', 'EVENING')).resolves.toBeDefined();
    });

    it('rejects confirming over an existing pending booking in the same slot', async () => {
      await booking(hall, '2027-06-12', 'EVENING');
      const other = await booking(hall, '2027-06-12', 'EVENING', 'DECLINED');
      await expectConstraint(
        prisma.booking.update({ where: { id: other.id }, data: { status: 'CONFIRMED' } }),
        'booking_no_overlap',
      );
    });

    it('holds when two requests for one slot race', async () => {
      const results = await Promise.allSettled(
        Array.from({ length: 5 }, () => booking(hall, '2027-06-19', 'FULL_DAY')),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    });
  });

  describe('exclusive use', () => {
    it('rejects a second confirmed booking in another space on the same date', async () => {
      await booking(hall, '2027-06-12', 'EVENING', 'CONFIRMED');
      await expectConstraint(
        booking(library, '2027-06-12', 'DAYTIME', 'CONFIRMED'),
        'booking_exclusive_use',
      );
    });

    it('allows pending requests in other spaces on a date with a confirmed booking', async () => {
      // The service rejects these for guests; the database only guards confirmed ones.
      await booking(hall, '2027-06-12', 'EVENING', 'CONFIRMED');
      await expect(booking(library, '2027-06-12', 'DAYTIME')).resolves.toBeDefined();
    });

    it('allows two confirmed sessions in the same space on one date', async () => {
      await booking(hall, '2027-06-12', 'DAYTIME', 'CONFIRMED');
      await expect(booking(hall, '2027-06-12', 'EVENING', 'CONFIRMED')).resolves.toBeDefined();
    });

    it('allows confirmed bookings in different spaces on different dates', async () => {
      await booking(hall, '2027-06-12', 'EVENING', 'CONFIRMED');
      await expect(booking(library, '2027-06-13', 'EVENING', 'CONFIRMED')).resolves.toBeDefined();
    });
  });

  describe('check constraints', () => {
    it.each([
      ['booking_guests_positive', { guests: 0 }],
      ['booking_total_matches', { totalCents: 600000 }],
      ['booking_deposit_within_total', { depositCents: 999999 }],
      ['booking_email_lower', { email: 'Alex@Example.com' }],
      ['booking_reference_format', { reference: 'EV-0OIL12' }],
      ['booking_currency_format', { currency: 'usd' }],
    ])('enforces %s', async (name, overrides) => {
      await expectConstraint(booking(hall, '2027-07-01', 'DAYTIME', 'PENDING', overrides), name);
    });

    it('rejects an end time before the start time', async () => {
      await expectConstraint(
        booking(hall, '2027-07-02', 'DAYTIME', 'PENDING', {
          startsAt: new Date('2027-07-02T17:00:00Z'),
          endsAt: new Date('2027-07-02T09:00:00Z'),
        }),
        'booking_time_order',
      );
    });

    it('rejects an invalid season and a negative price', async () => {
      await expectConstraint(
        prisma.space.update({
          where: { id: hall },
          data: { seasonStartMonth: 13, seasonEndMonth: 2 },
        }),
        'space_season_valid',
      );
      await expectConstraint(
        prisma.spaceRate.create({
          data: { spaceId: hall, session: 'DAYTIME', dayBand: 'MON_THU', priceCents: -1 },
        }),
        'space_rate_price_non_negative',
      );
    });

    it('restricts deleting a space that has bookings', async () => {
      await booking(hall, '2027-07-03', 'DAYTIME');
      await expect(prisma.space.delete({ where: { id: hall } })).rejects.toBeDefined();
    });
  });
});
