import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaClient } from '../src/generated/prisma/client';
import { BookingsService } from '../src/modules/bookings/bookings.service';
import { MailService } from '../src/modules/mail/mail.service';
import { addDays, todayIn } from '../src/modules/venue/venue-time';
import { createTestApp } from './app';
import { resetData, testPrisma } from './db';
import { TZ, insertBooking, seedCatalogue, upcoming } from './fixtures';

describe('guest bookings', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let mail: MailService;
  let bookings: BookingsService;
  let ids: Record<string, string>;
  let ipCounter = 1;

  /** A fresh client IP per test, so per-IP limits do not leak between tests. */
  let ip = '';
  const http = () => request(app.getHttpServer());
  const post = (path: string) => http().post(`/api/v1${path}`).set('X-Forwarded-For', ip);

  const valid = (overrides: Record<string, unknown> = {}) => ({
    space: 'the-grand-hall',
    date: upcoming(6),
    session: 'FULL_DAY',
    guests: 120,
    occasion: 'WEDDING',
    firstName: ' Alex ',
    lastName: 'Morgan',
    email: 'Alex.Morgan@Example.com',
    phone: '+00 7000 000000',
    eventName: 'Morgan & Lee wedding',
    notes: 'Vegetarian menu for 12 guests',
    acceptTerms: true,
    ...overrides,
  });

  beforeAll(async () => {
    prisma = testPrisma();
    app = await createTestApp();
    mail = app.get(MailService);
    bookings = app.get(BookingsService);
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await resetData(prisma);
    ids = await seedCatalogue(prisma);
    mail.outbox.length = 0;
    ip = `10.0.0.${ipCounter++}`;
  });

  describe('POST /public/bookings', () => {
    it('creates a pending booking with server-side prices, an audit event and an email', async () => {
      const res = await post('/public/bookings').send(valid()).expect(201);
      const b = res.body.data;
      expect(b.reference).toMatch(/^EV-[A-HJ-NP-Z2-9]{6}$/);
      expect(b).toMatchObject({
        status: 'PENDING',
        space: { slug: 'the-grand-hall', name: 'The Grand Hall' },
        session: 'FULL_DAY',
        guests: 120,
        firstName: 'Alex',
        email: 'alex.morgan@example.com',
        spaceHireCents: 480000,
        taxCents: 48000,
        totalCents: 528000,
        depositCents: 132000,
        canCancel: true,
        depositDueDate: null,
      });
      expect(b.timeline).toEqual([expect.objectContaining({ type: 'CREATED' })]);

      const row = await prisma.booking.findUniqueOrThrow({ where: { reference: b.reference } });
      // Evening ends 01:00 next day in the venue time zone (New York).
      expect(row.endsAt.getTime() - row.startsAt.getTime()).toBe(16 * 3600_000);

      expect(mail.outbox).toHaveLength(1);
      expect(mail.outbox[0].to).toBe('alex.morgan@example.com');
      expect(mail.outbox[0].subject).toContain(b.reference);
      expect(mail.outbox[0].text).toContain('$5,280.00');
    });

    it('returns 409 SLOT_TAKEN when the slot is held by a pending request', async () => {
      const date = upcoming(6);
      await insertBooking(prisma, ids['the-grand-hall'], date, 'EVENING');
      const res = await post('/public/bookings').send(valid({ date })).expect(409);
      expect(res.body.error.code).toBe('SLOT_TAKEN');
    });

    it('returns 409 DATE_EXCLUSIVE when another space is confirmed that date', async () => {
      const date = upcoming(6);
      await insertBooking(prisma, ids['the-library'], date, 'DAYTIME', 'CONFIRMED');
      const res = await post('/public/bookings').send(valid({ date })).expect(409);
      expect(res.body.error.code).toBe('DATE_EXCLUSIVE');
    });

    it('lets exactly one of several simultaneous requests win', async () => {
      const date = upcoming(5);
      const results = await Promise.all(
        Array.from({ length: 4 }, (_, i) =>
          http()
            .post('/api/v1/public/bookings')
            .set('X-Forwarded-For', `10.9.${ipCounter}.${i}`)
            .send(valid({ date })),
        ),
      );
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(3);
      for (const r of results.filter((x) => x.status === 409)) {
        expect(r.body.error.code).toBe('SLOT_TAKEN');
      }
    });

    it('returns the same booking for a repeated Idempotency-Key', async () => {
      const key = 'submit-1234567890';
      const first = await post('/public/bookings').set('Idempotency-Key', key).send(valid());
      const second = await post('/public/bookings').set('Idempotency-Key', key).send(valid());
      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
      expect(second.body.data.reference).toBe(first.body.data.reference);
      expect(await prisma.booking.count()).toBe(1);

      const other = await post('/public/bookings')
        .set('Idempotency-Key', key)
        .send(valid({ email: 'someone@example.com' }))
        .expect(409);
      expect(other.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    });

    it.each([
      ['missing terms', { acceptTerms: false }],
      ['bad email', { email: 'alex.morgan@' }],
      ['short phone', { phone: '12345' }],
      ['letters in phone', { phone: '+00 abc 000000' }],
      ['empty name', { firstName: '   ' }],
      ['long notes', { notes: 'x'.repeat(2001) }],
      ['unknown occasion', { occasion: 'PARTY' }],
      ['client price', { totalCents: 1 }],
      ['client status', { status: 'CONFIRMED' }],
    ])('rejects %s with VALIDATION_FAILED', async (_label, overrides) => {
      const res = await post('/public/bookings').send(valid(overrides)).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(await prisma.booking.count()).toBe(0);
    });

    it('rejects too many guests, past dates and bad idempotency keys', async () => {
      expect(
        (await post('/public/bookings').send(valid({ space: 'the-library', guests: 61 }))).body
          .error.code,
      ).toBe('GUESTS_OVER_CAPACITY');
      expect(
        (await post('/public/bookings').send(valid({ date: todayIn(TZ) }))).body.error.code,
      ).toBe('DATE_OUT_OF_RANGE');
      expect(
        (await post('/public/bookings').set('Idempotency-Key', 'x').send(valid())).body.error.code,
      ).toBe('VALIDATION_FAILED');
    });

    it('limits booking requests to 10 an hour per IP', async () => {
      const statuses: number[] = [];
      for (let i = 0; i < 11; i++) {
        const res = await post('/public/bookings').send(
          valid({ date: addDays(upcoming(1), i * 7) }),
        );
        statuses.push(res.status);
      }
      expect(statuses.slice(0, 10).every((s) => s === 201)).toBe(true);
      expect(statuses[10]).toBe(429);
    });

    it('stores notes as plain text', async () => {
      const notes = '<img src=x onerror=alert(1)>';
      const res = await post('/public/bookings').send(valid({ notes })).expect(201);
      const row = await prisma.booking.findUniqueOrThrow({
        where: { reference: res.body.data.reference },
      });
      expect(row.notes).toBe(notes);
      expect(mail.outbox[0].html).not.toContain('<img');
    });
  });

  describe('POST /public/bookings/lookup', () => {
    it('finds a booking by reference and email, case-insensitively', async () => {
      const created = (await post('/public/bookings').send(valid()).expect(201)).body.data;
      const res = await post('/public/bookings/lookup')
        .send({ reference: created.reference.toLowerCase(), email: 'ALEX.MORGAN@example.com' })
        .expect(200);
      expect(res.body.data.reference).toBe(created.reference);
      expect(res.body.data).not.toHaveProperty('phone');
      expect(res.body.data).not.toHaveProperty('notes');
    });

    it('gives the same answer for a wrong email and an unknown reference', async () => {
      const created = (await post('/public/bookings').send(valid()).expect(201)).body.data;
      const wrongEmail = await post('/public/bookings/lookup')
        .send({ reference: created.reference, email: 'other@example.com' })
        .expect(404);
      const unknown = await post('/public/bookings/lookup')
        .send({ reference: 'EV-ZZZZZZ', email: 'alex.morgan@example.com' })
        .expect(404);
      expect(wrongEmail.body.error.message).toBe(unknown.body.error.message);
      expect(wrongEmail.body.error.code).toBe('BOOKING_NOT_FOUND');
    });

    it('cools down after 5 failures from one IP, even for correct details', async () => {
      const created = (await post('/public/bookings').send(valid()).expect(201)).body.data;
      for (let i = 0; i < 5; i++) {
        await post('/public/bookings/lookup')
          .send({ reference: 'EV-ZZZZZZ', email: 'x@example.com' })
          .expect(404);
      }
      const blocked = await post('/public/bookings/lookup')
        .send({ reference: created.reference, email: 'alex.morgan@example.com' })
        .expect(429);
      expect(blocked.body.error.code).toBe('LOOKUP_COOLDOWN');

      // A different IP is unaffected.
      ip = '10.200.0.1';
      await post('/public/bookings/lookup')
        .send({ reference: created.reference, email: 'alex.morgan@example.com' })
        .expect(200);
    });
  });

  describe('guest cancel', () => {
    it('cancels a pending booking, frees the slot and emails the guest', async () => {
      const created = (await post('/public/bookings').send(valid()).expect(201)).body.data;
      mail.outbox.length = 0;
      const res = await post(`/public/bookings/${created.reference}/cancel`)
        .send({ email: 'alex.morgan@example.com' })
        .expect(200);
      expect(res.body.data).toMatchObject({ status: 'CANCELLED', canCancel: false });
      expect(res.body.data.timeline.map((e: { type: string }) => e.type)).toEqual([
        'CREATED',
        'CANCELLED',
      ]);
      expect(mail.outbox[0].subject).toContain('cancelled');

      await post('/public/bookings').send(valid()).expect(201);
    });

    it('requires the matching email and refuses a second cancel', async () => {
      const created = (await post('/public/bookings').send(valid()).expect(201)).body.data;
      await post(`/public/bookings/${created.reference}/cancel`)
        .send({ email: 'other@example.com' })
        .expect(404);
      await post(`/public/bookings/${created.reference}/cancel`)
        .send({ email: 'alex.morgan@example.com' })
        .expect(200);
      const again = await post(`/public/bookings/${created.reference}/cancel`)
        .send({ email: 'alex.morgan@example.com' })
        .expect(409);
      expect(again.body.error.code).toBe('CANNOT_CANCEL');
    });
  });

  describe('status transitions', () => {
    it('confirming auto-declines same-date requests in other spaces and emails everyone', async () => {
      const date = upcoming(6);
      const hall = (await post('/public/bookings').send(valid({ date })).expect(201)).body.data;
      const library = (
        await post('/public/bookings')
          .send(valid({ date, space: 'the-library', guests: 40, email: 'sam@example.com' }))
          .expect(201)
      ).body.data;
      mail.outbox.length = 0;

      const row = await prisma.booking.findUniqueOrThrow({ where: { reference: hall.reference } });
      const result = await bookings.transition(row.id, 'CONFIRMED', { type: 'STAFF' });
      expect(result.booking.status).toBe('CONFIRMED');
      expect(result.autoDeclined.map((b) => b.reference)).toEqual([library.reference]);

      const declined = await post('/public/bookings/lookup')
        .send({ reference: library.reference, email: 'sam@example.com' })
        .expect(200);
      expect(declined.body.data.status).toBe('DECLINED');
      expect(declined.body.data.statusReason).toMatch(/exclusive event/);

      const confirmed = await post('/public/bookings/lookup')
        .send({ reference: hall.reference, email: 'alex.morgan@example.com' })
        .expect(200);
      expect(confirmed.body.data.depositDueDate).toBe(addDays(todayIn(TZ), 14));
      expect(mail.outbox.map((m) => m.to).sort()).toEqual([
        'alex.morgan@example.com',
        'sam@example.com',
      ]);
    });

    it('refuses invalid transitions and guest confirmation', async () => {
      const created = (await post('/public/bookings').send(valid()).expect(201)).body.data;
      const row = await prisma.booking.findUniqueOrThrow({
        where: { reference: created.reference },
      });
      await expect(
        bookings.transition(row.id, 'CONFIRMED', { type: 'GUEST' }),
      ).rejects.toMatchObject({
        code: 'INVALID_TRANSITION',
      });
      await bookings.transition(row.id, 'DECLINED', { type: 'STAFF' }, 'Fully booked');
      await expect(
        bookings.transition(row.id, 'CONFIRMED', { type: 'STAFF' }),
      ).rejects.toMatchObject({
        code: 'INVALID_TRANSITION',
      });
    });

    it('stops a confirmed guest from cancelling on the event day itself', async () => {
      const created = (await post('/public/bookings').send(valid()).expect(201)).body.data;
      const row = await prisma.booking.findUniqueOrThrow({
        where: { reference: created.reference },
      });
      await bookings.transition(row.id, 'CONFIRMED', { type: 'STAFF' });
      // Move the event to "today" in the venue time zone.
      await prisma.booking.update({
        where: { id: row.id },
        data: { eventDate: new Date(`${todayIn(TZ)}T00:00:00Z`) },
      });
      const res = await post(`/public/bookings/${created.reference}/cancel`)
        .send({ email: 'alex.morgan@example.com' })
        .expect(409);
      expect(res.body.error.code).toBe('CANNOT_CANCEL');
    });
  });
});
