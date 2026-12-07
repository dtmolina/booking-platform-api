import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaClient } from '../src/generated/prisma/client';
import { addDays, addMonths, todayIn } from '../src/modules/venue/venue-time';
import { createTestApp } from './app';
import { resetData, testPrisma } from './db';
import { TZ, insertBooking, seedCatalogue, upcoming } from './fixtures';

describe('public catalogue and availability', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let ids: Record<string, string>;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    prisma = testPrisma();
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await resetData(prisma);
    ids = await seedCatalogue(prisma);
  });

  describe('GET /public/spaces', () => {
    it('lists active spaces in order with their lowest price', async () => {
      const res = await http().get('/api/v1/public/spaces').expect(200);
      expect(res.body.data.map((s: { slug: string }) => s.slug)).toEqual([
        'the-grand-hall',
        'the-garden-terrace',
        'the-library',
        'the-lawns',
      ]);
      expect(res.body.data[0]).toMatchObject({
        name: 'The Grand Hall',
        maxCapacity: 220,
        fromPriceCents: 320000,
        currency: 'USD',
        season: null,
      });
      expect(res.body.data[3].season).toEqual({ startMonth: 5, endMonth: 9 });
    });

    it('hides inactive spaces', async () => {
      await prisma.space.update({ where: { id: ids['the-library'] }, data: { active: false } });
      const res = await http().get('/api/v1/public/spaces').expect(200);
      expect(res.body.data).toHaveLength(3);
      await http().get('/api/v1/public/spaces/the-library').expect(404);
    });
  });

  describe('GET /public/spaces/:slug', () => {
    it('returns layouts, inclusions and 9 ordered rates', async () => {
      const res = await http().get('/api/v1/public/spaces/the-grand-hall').expect(200);
      expect(res.body.data.layouts[0]).toEqual({
        layout: 'Banquet (rounds)',
        guests: 220,
        note: 'With dance floor 180',
      });
      expect(res.body.data.rates).toHaveLength(9);
      expect(res.body.data.rates[0]).toEqual({
        session: 'DAYTIME',
        dayBand: 'MON_THU',
        priceCents: 320000,
      });
      expect(res.body.data.rates[8]).toEqual({
        session: 'FULL_DAY',
        dayBand: 'SATURDAY',
        priceCents: 480000,
      });
    });

    it('returns SPACE_NOT_FOUND for an unknown slug', async () => {
      const res = await http().get('/api/v1/public/spaces/the-ballroom').expect(404);
      expect(res.body.error.code).toBe('SPACE_NOT_FOUND');
    });
  });

  describe('GET /public/availability', () => {
    it('reproduces the spec P2 scenario for a Saturday in June', async () => {
      const saturday = upcoming(6, 30, 6);
      await insertBooking(prisma, ids['the-garden-terrace'], saturday, 'DAYTIME');
      await insertBooking(prisma, ids['the-lawns'], saturday, 'FULL_DAY');

      const res = await http()
        .get('/api/v1/public/availability')
        .query({ date: saturday, guests: 120 })
        .expect(200);
      const [hall, terrace, library, lawns] = res.body.data.spaces;

      expect(res.body.data.dayBand).toBe('SATURDAY');
      expect(hall.state).toBe('AVAILABLE');
      expect(hall.sessions.map((s: { state: string }) => s.state)).toEqual([
        'AVAILABLE',
        'AVAILABLE',
        'AVAILABLE',
      ]);
      expect(hall.sessions[2].priceCents).toBe(480000);
      expect(terrace.sessions.map((s: { state: string }) => s.state)).toEqual([
        'BOOKED',
        'AVAILABLE',
        'BOOKED',
      ]);
      expect(terrace.sessions[1].priceCents).toBe(240000);
      expect(library.state).toBe('TOO_SMALL');
      expect(lawns.state).toBe('UNAVAILABLE');
      expect(lawns.nearestFreeDates).toHaveLength(3);
      expect(lawns.nearestFreeDates).toContain(addDays(saturday, -1));
      expect(lawns.nearestFreeDates).toContain(addDays(saturday, 1));
    });

    it('blocks every other space once a booking is confirmed (exclusive use)', async () => {
      const date = upcoming(5);
      await insertBooking(prisma, ids['the-library'], date, 'DAYTIME', 'CONFIRMED');
      const res = await http().get('/api/v1/public/availability').query({ date }).expect(200);
      const states = Object.fromEntries(
        res.body.data.spaces.map((s: { slug: string; state: string }) => [s.slug, s.state]),
      );
      expect(states['the-grand-hall']).toBe('UNAVAILABLE');
      expect(states['the-library']).toBe('AVAILABLE'); // its evening is still free
      const hall = res.body.data.spaces[0];
      expect(hall.sessions[0].state).toBe('EXCLUSIVE');
    });

    it('marks The Lawns out of season in winter', async () => {
      const date = upcoming(3, 30, 1);
      const res = await http()
        .get('/api/v1/public/availability')
        .query({ date, space: 'the-lawns' })
        .expect(200);
      expect(res.body.data.spaces).toHaveLength(1);
      expect(res.body.data.spaces[0].state).toBe('OUT_OF_SEASON');
      expect(res.body.data.spaces[0].sessions[0].state).toBe('CLOSED');
    });

    it('rejects today, past dates and dates beyond 24 months', async () => {
      const today = todayIn(TZ);
      for (const date of [today, addDays(today, -3), addDays(addMonths(today, 24), 1)]) {
        const res = await http().get('/api/v1/public/availability').query({ date }).expect(400);
        expect(res.body.error.code).toBe('DATE_OUT_OF_RANGE');
      }
      await http()
        .get('/api/v1/public/availability')
        .query({ date: addDays(today, 1) })
        .expect(200);
    });

    it('validates query parameters', async () => {
      const bad = [
        { date: '12/06/2027' },
        { date: '2027-02-30' },
        { date: upcoming(6), guests: 0 },
        { date: upcoming(6), guests: 'many' },
        { date: upcoming(6), space: '../etc' },
        { date: upcoming(6), extra: 'x' },
      ];
      for (const query of bad) {
        const res = await http().get('/api/v1/public/availability').query(query).expect(400);
        expect(['VALIDATION_FAILED', 'INVALID_DATE']).toContain(res.body.error.code);
      }
    });
  });

  describe('GET /public/availability/calendar', () => {
    it('returns a state for every day of the month', async () => {
      const saturday = upcoming(6, 40);
      const month = saturday.slice(0, 7);
      await insertBooking(prisma, ids['the-grand-hall'], saturday, 'EVENING');
      await insertBooking(prisma, ids['the-grand-hall'], addDays(saturday, 1), 'FULL_DAY');

      const res = await http()
        .get('/api/v1/public/availability/calendar')
        .query({ space: 'the-grand-hall', month })
        .expect(200);
      const days = Object.fromEntries(res.body.data.days.map((d: { date: string }) => [d.date, d]));
      expect(days[saturday]).toMatchObject({
        state: 'LIMITED',
        sessions: { DAYTIME: true, EVENING: false, FULL_DAY: false },
      });
      if (days[addDays(saturday, 1)]) expect(days[addDays(saturday, 1)].state).toBe('BOOKED');
      expect(res.body.data.firstBookableDate).toBe(addDays(todayIn(TZ), 1));
    });

    it('closes past days in the current month', async () => {
      const month = todayIn(TZ).slice(0, 7);
      const res = await http()
        .get('/api/v1/public/availability/calendar')
        .query({ space: 'the-library', month })
        .expect(200);
      const today = res.body.data.days.find((d: { date: string }) => d.date === todayIn(TZ));
      expect(today.state).toBe('CLOSED');
    });
  });

  describe('POST /public/quotes', () => {
    it('prices the spec example: Grand Hall, Saturday, full day', async () => {
      const date = upcoming(6);
      const res = await http()
        .post('/api/v1/public/quotes')
        .send({ space: 'the-grand-hall', date, session: 'FULL_DAY', guests: 120 })
        .expect(200);
      expect(res.body.data).toMatchObject({
        available: true,
        dayBand: 'SATURDAY',
        spaceHireCents: 480000,
        taxCents: 48000,
        totalCents: 528000,
        depositCents: 132000,
        currency: 'USD',
      });
    });

    it('reports a taken session as unavailable', async () => {
      const date = upcoming(2);
      await insertBooking(prisma, ids['the-library'], date, 'DAYTIME');
      const res = await http()
        .post('/api/v1/public/quotes')
        .send({ space: 'the-library', date, session: 'FULL_DAY', guests: 40 })
        .expect(200);
      expect(res.body.data).toMatchObject({ available: false, spaceHireCents: 150000 });
    });

    it('rejects too many guests and never accepts a client price', async () => {
      const date = upcoming(2);
      const over = await http()
        .post('/api/v1/public/quotes')
        .send({ space: 'the-library', date, session: 'DAYTIME', guests: 61 })
        .expect(400);
      expect(over.body.error.code).toBe('GUESTS_OVER_CAPACITY');

      const injected = await http()
        .post('/api/v1/public/quotes')
        .send({ space: 'the-library', date, session: 'DAYTIME', guests: 10, priceCents: 1 })
        .expect(400);
      expect(injected.body.error.code).toBe('VALIDATION_FAILED');
    });
  });
});
