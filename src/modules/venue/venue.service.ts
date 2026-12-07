import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DomainError } from '../../common/errors';
import { Env } from '../../config/env';
import type { Session } from '../../generated/prisma/enums';
import { quote, Quote } from '../pricing/pricing';
import { IsoDate, addDays, addMonths, isIsoDate, sessionWindow, todayIn } from './venue-time';

/** Venue-wide settings and date rules, read from configuration. */
@Injectable()
export class VenueService {
  readonly timeZone: string;
  readonly currency: string;
  private readonly taxRateBps: number;
  private readonly depositRateBps: number;
  private readonly horizonMonths: number;

  constructor(config: ConfigService<Env, true>) {
    this.timeZone = config.get('VENUE_TIMEZONE', { infer: true });
    this.currency = config.get('CURRENCY', { infer: true });
    this.taxRateBps = config.get('TAX_RATE_BPS', { infer: true });
    this.depositRateBps = config.get('DEPOSIT_RATE_BPS', { infer: true });
    this.horizonMonths = config.get('BOOKING_HORIZON_MONTHS', { infer: true });
  }

  today(now: Date = new Date()): IsoDate {
    return todayIn(this.timeZone, now);
  }

  /** First and last dates a guest may request: tomorrow to the booking horizon. */
  bookableRange(now: Date = new Date()): { first: IsoDate; last: IsoDate } {
    const today = this.today(now);
    return { first: addDays(today, 1), last: addMonths(today, this.horizonMonths) };
  }

  isBookable(date: IsoDate, now: Date = new Date()): boolean {
    const { first, last } = this.bookableRange(now);
    return date >= first && date <= last;
  }

  /** Throws a 400 unless the date is a real calendar date inside the bookable range. */
  assertBookable(date: string, now: Date = new Date()): asserts date is IsoDate {
    if (!isIsoDate(date)) {
      throw new DomainError('INVALID_DATE', 'Enter a date as YYYY-MM-DD.');
    }
    if (!this.isBookable(date, now)) {
      const { first, last } = this.bookableRange(now);
      throw new DomainError(
        'DATE_OUT_OF_RANGE',
        `Choose a date from ${first} to ${last}.`,
        HttpStatus.BAD_REQUEST,
        { first, last },
      );
    }
  }

  window(date: IsoDate, session: Session): { startsAt: Date; endsAt: Date } {
    return sessionWindow(date, session, this.timeZone);
  }

  price(spaceHireCents: number): Quote {
    return quote(spaceHireCents, this.taxRateBps, this.depositRateBps, this.currency);
  }
}
