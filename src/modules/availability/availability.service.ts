import { HttpStatus, Injectable } from '@nestjs/common';
import { DomainError } from '../../common/errors';
import type { Session } from '../../generated/prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { LayoutDto } from '../catalogue/catalogue.dto';
import { CatalogueService, SpaceWithRates } from '../catalogue/catalogue.service';
import {
  IsoDate,
  SESSIONS,
  addDays,
  datesOfMonth,
  dayBand,
  fromDbDate,
  isIsoDate,
  toDbDate,
} from '../venue/venue-time';
import { VenueService } from '../venue/venue.service';
import {
  ActiveBooking,
  SessionState,
  dayState,
  inSeason,
  sessionStates,
} from './availability.rules';
import {
  CalendarDto,
  DayAvailabilityDto,
  QuoteDto,
  QuoteRequestDto,
  SpaceAvailabilityDto,
} from './availability.dto';

const NEAREST_WINDOW_DAYS = 21;
const NEAREST_COUNT = 3;

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalogue: CatalogueService,
    private readonly venue: VenueService,
  ) {}

  /** Pending and confirmed bookings with an event date in [from, to]. */
  async activeBookings(from: IsoDate, to: IsoDate, spaceIds?: string[]): Promise<ActiveBooking[]> {
    const rows = await this.prisma.booking.findMany({
      where: {
        status: { in: ['PENDING', 'CONFIRMED'] },
        eventDate: { gte: toDbDate(from), lte: toDbDate(to) },
        // Exclusive use depends on confirmed bookings in any space, so a space filter
        // must still include confirmed bookings elsewhere.
        ...(spaceIds ? { OR: [{ spaceId: { in: spaceIds } }, { status: 'CONFIRMED' }] } : {}),
      },
      select: { spaceId: true, eventDate: true, session: true, status: true },
    });
    return rows.map((r) => ({ ...r, eventDate: fromDbDate(r.eventDate) }));
  }

  private statesFor(
    space: SpaceWithRates,
    date: IsoDate,
    bookings: readonly ActiveBooking[],
  ): Record<Session, SessionState> {
    const onDate = bookings.filter((b) => b.eventDate === date);
    return sessionStates(space, date, this.venue.isBookable(date), onDate);
  }

  private rateFor(space: SpaceWithRates, date: IsoDate, session: Session): number {
    const band = dayBand(date);
    const rate = space.rates.find((r) => r.session === session && r.dayBand === band);
    if (!rate) {
      throw new DomainError(
        'RATE_MISSING',
        'This space has no price for that session.',
        HttpStatus.CONFLICT,
      );
    }
    return rate.priceCents;
  }

  /** P2: every space and session for one date and party size. */
  async forDate(date: string, guests?: number, spaceSlug?: string): Promise<DayAvailabilityDto> {
    this.venue.assertBookable(date);
    const spaces = spaceSlug
      ? [await this.catalogue.activeSpaceBySlug(spaceSlug)]
      : await this.catalogue.activeSpaces();

    const from = addDays(date, -NEAREST_WINDOW_DAYS);
    const to = addDays(date, NEAREST_WINDOW_DAYS);
    const bookings = await this.activeBookings(
      from,
      to,
      spaceSlug ? spaces.map((s) => s.id) : undefined,
    );

    const result = spaces.map((space): SpaceAvailabilityDto => {
      const states = this.statesFor(space, date, bookings);
      const sessions = SESSIONS.map((session) => ({
        session,
        state: states[session],
        priceCents: this.rateFor(space, date, session),
      }));
      const tooSmall = guests !== undefined && guests > space.maxCapacity;
      const anyOpen = sessions.some((s) => s.state === 'AVAILABLE');
      const state = tooSmall
        ? 'TOO_SMALL'
        : !inSeason(space, date)
          ? 'OUT_OF_SEASON'
          : anyOpen
            ? 'AVAILABLE'
            : 'UNAVAILABLE';
      return {
        slug: space.slug,
        name: space.name,
        kind: space.kind,
        summary: space.summary,
        maxCapacity: space.maxCapacity,
        layouts: space.layouts as unknown as LayoutDto[],
        state,
        sessions,
        nearestFreeDates:
          state === 'UNAVAILABLE' || state === 'OUT_OF_SEASON'
            ? this.nearestFree(space, date, bookings)
            : [],
      };
    });

    return {
      date,
      guests,
      dayBand: dayBand(date),
      currency: this.venue.currency,
      spaces: result,
    };
  }

  private nearestFree(
    space: SpaceWithRates,
    date: IsoDate,
    bookings: readonly ActiveBooking[],
  ): IsoDate[] {
    const found: IsoDate[] = [];
    for (let offset = 1; offset <= NEAREST_WINDOW_DAYS && found.length < NEAREST_COUNT; offset++) {
      for (const candidate of [addDays(date, -offset), addDays(date, offset)]) {
        if (found.length >= NEAREST_COUNT) break;
        const states = this.statesFor(space, candidate, bookings);
        if (SESSIONS.some((s) => states[s] === 'AVAILABLE')) found.push(candidate);
      }
    }
    return found.sort();
  }

  /** P4: day states for one space and month. */
  async calendar(spaceSlug: string, month: string): Promise<CalendarDto> {
    const space = await this.catalogue.activeSpaceBySlug(spaceSlug);
    const dates = datesOfMonth(month);
    const bookings = await this.activeBookings(dates[0], dates[dates.length - 1], [space.id]);
    const { first, last } = this.venue.bookableRange();
    return {
      space: space.slug,
      month,
      firstBookableDate: first,
      lastBookableDate: last,
      days: dates.map((date) => {
        const states = this.statesFor(space, date, bookings);
        return {
          date,
          state: dayState(states),
          sessions: {
            DAYTIME: states.DAYTIME === 'AVAILABLE',
            EVENING: states.EVENING === 'AVAILABLE',
            FULL_DAY: states.FULL_DAY === 'AVAILABLE',
          },
        };
      }),
    };
  }

  /** Price and availability for one space, date and session. */
  async quote(request: QuoteRequestDto): Promise<QuoteDto> {
    const { space, states, date, spaceHireCents } = await this.check(request);
    const price = this.venue.price(spaceHireCents);
    return {
      space: space.slug,
      date,
      session: request.session,
      dayBand: dayBand(date),
      guests: request.guests,
      available: states[request.session] === 'AVAILABLE',
      ...price,
    };
  }

  /**
   * Validates a requested slot and returns its current state. Used by quotes and,
   * inside the booking transaction, by booking creation.
   */
  async check(request: QuoteRequestDto): Promise<{
    space: SpaceWithRates;
    date: IsoDate;
    states: Record<Session, SessionState>;
    spaceHireCents: number;
  }> {
    if (!isIsoDate(request.date)) {
      throw new DomainError('INVALID_DATE', 'Enter a date as YYYY-MM-DD.');
    }
    this.venue.assertBookable(request.date);
    const date: IsoDate = request.date;
    const space = await this.catalogue.activeSpaceBySlug(request.space);
    if (request.guests > space.maxCapacity) {
      throw new DomainError(
        'GUESTS_OVER_CAPACITY',
        `${space.name} hosts up to ${space.maxCapacity} guests.`,
        HttpStatus.BAD_REQUEST,
        { maxCapacity: space.maxCapacity },
      );
    }
    if (!inSeason(space, date)) {
      throw new DomainError(
        'OUT_OF_SEASON',
        `${space.name} is not available in that month.`,
        HttpStatus.BAD_REQUEST,
      );
    }
    const bookings = await this.activeBookings(date, date, [space.id]);
    return {
      space,
      date,
      states: this.statesFor(space, date, bookings),
      spaceHireCents: this.rateFor(space, date, request.session),
    };
  }
}
