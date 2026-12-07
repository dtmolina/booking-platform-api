import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DomainError } from '../../common/errors';
import { FailureLimiter } from '../../common/rate-limit/failure-limiter';
import { Env } from '../../config/env';
import type { Booking, BookingEvent, Space } from '../../generated/prisma/client';
import type { ActorType, BookingStatus } from '../../generated/prisma/enums';
import { isUniqueViolation, violatedConstraint } from '../../prisma/prisma-errors';
import { PrismaService } from '../../prisma/prisma.service';
import { AvailabilityService } from '../availability/availability.service';
import { templates } from '../mail/mail.templates';
import { MailService } from '../mail/mail.service';
import { addDays, fromDbDate, toDbDate, todayIn } from '../venue/venue-time';
import { VenueService } from '../venue/venue.service';
import { SESSION_LABELS, formatDate, formatMoney } from './booking-format';
import { canTransition } from './booking-transitions';
import { BookingViewDto, CreateBookingDto } from './bookings.dto';
import { newReference, normaliseReference } from './reference';

type BookingWithSpace = Booking & { space: Space };
type BookingWithDetail = BookingWithSpace & { events: BookingEvent[] };

export interface Actor {
  type: ActorType;
  staffId?: string;
}

/** Event types a guest may see on their timeline; staff notes stay internal. */
const GUEST_VISIBLE = new Set([
  'CREATED',
  'CONFIRMED',
  'DECLINED',
  'CANCELLED',
  'COMPLETED',
  'DEPOSIT_RECEIVED',
]);

const NOT_FOUND_MESSAGE = "We couldn't find a booking with those details.";
const LOOKUP_MAX_FAILURES = 5;
const LOOKUP_WINDOW_MS = 15 * 60_000;
const REFERENCE_ATTEMPTS = 5;

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);
  private readonly lookupLimiter = new FailureLimiter(
    'LOOKUP_COOLDOWN',
    LOOKUP_MAX_FAILURES,
    LOOKUP_WINDOW_MS,
  );
  private readonly webOrigin: string;
  private readonly venueName: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: AvailabilityService,
    private readonly venue: VenueService,
    private readonly mail: MailService,
    config: ConfigService<Env, true>,
  ) {
    this.webOrigin = config.get('WEB_ORIGIN', { infer: true });
    this.venueName = config.get('VENUE_NAME', { infer: true });
  }

  // ---------------------------------------------------------------------------
  // Guest: create
  // ---------------------------------------------------------------------------

  async create(dto: CreateBookingDto, idempotencyKey?: string): Promise<BookingViewDto> {
    if (idempotencyKey) {
      const existing = await this.findByIdempotencyKey(idempotencyKey);
      if (existing) return this.idempotentResult(existing, dto.email);
    }

    const { space, date, states, spaceHireCents } = await this.availability.check(dto);
    const state = states[dto.session];
    if (state === 'EXCLUSIVE') {
      throw new DomainError(
        'DATE_EXCLUSIVE',
        'The venue is already reserved for another event on that date.',
        HttpStatus.CONFLICT,
      );
    }
    if (state !== 'AVAILABLE') {
      throw new DomainError(
        'SLOT_TAKEN',
        'That session was just booked. Please choose another date or session.',
        HttpStatus.CONFLICT,
      );
    }
    const price = this.venue.price(spaceHireCents);
    const window = this.venue.window(date, dto.session);

    let booking: BookingWithSpace | undefined;
    for (let attempt = 1; !booking; attempt++) {
      try {
        booking = await this.prisma.booking.create({
          data: {
            reference: newReference(),
            idempotencyKey: idempotencyKey ?? null,
            spaceId: space.id,
            eventDate: toDbDate(date),
            session: dto.session,
            startsAt: window.startsAt,
            endsAt: window.endsAt,
            status: 'PENDING',
            occasion: dto.occasion,
            guests: dto.guests,
            eventName: dto.eventName ?? null,
            notes: dto.notes ?? null,
            firstName: dto.firstName,
            lastName: dto.lastName,
            email: dto.email,
            phone: dto.phone,
            company: dto.company ?? null,
            spaceHireCents: price.spaceHireCents,
            taxCents: price.taxCents,
            totalCents: price.totalCents,
            depositCents: price.depositCents,
            currency: price.currency,
            events: { create: { type: 'CREATED', toStatus: 'PENDING', actorType: 'GUEST' } },
          },
          include: { space: true },
        });
      } catch (error) {
        const constraint = violatedConstraint(error);
        if (constraint === 'booking_no_overlap') {
          throw new DomainError(
            'SLOT_TAKEN',
            'That session was just booked. Please choose another date or session.',
            HttpStatus.CONFLICT,
          );
        }
        if (idempotencyKey && isUniqueViolation(error, 'idempotency')) {
          const existing = await this.findByIdempotencyKey(idempotencyKey);
          if (existing) return this.idempotentResult(existing, dto.email);
        }
        if (isUniqueViolation(error, 'reference') && attempt < REFERENCE_ATTEMPTS) continue;
        throw error;
      }
    }

    await this.mail.send(booking.email, templates.bookingReceived(this.mailData(booking)));
    return this.view(await this.loadDetail(booking.id));
  }

  private findByIdempotencyKey(key: string): Promise<BookingWithDetail | null> {
    return this.prisma.booking.findUnique({
      where: { idempotencyKey: key },
      include: { space: true, events: { orderBy: { createdAt: 'asc' } } },
    });
  }

  private idempotentResult(existing: BookingWithDetail, email: string): BookingViewDto {
    if (existing.email !== email) {
      throw new DomainError(
        'IDEMPOTENCY_KEY_REUSED',
        'This request key was already used for a different booking.',
        HttpStatus.CONFLICT,
      );
    }
    return this.view(existing);
  }

  // ---------------------------------------------------------------------------
  // Guest: lookup and cancel (reference plus email on every call)
  // ---------------------------------------------------------------------------

  async lookup(reference: string, email: string, clientKey: string): Promise<BookingViewDto> {
    return this.view(await this.findForGuest(reference, email, clientKey));
  }

  async cancelByGuest(
    reference: string,
    email: string,
    clientKey: string,
  ): Promise<BookingViewDto> {
    const booking = await this.findForGuest(reference, email, clientKey);
    if (!this.guestCanCancel(booking)) {
      throw new DomainError(
        'CANNOT_CANCEL',
        'This booking can no longer be cancelled online. Please contact us.',
        HttpStatus.CONFLICT,
      );
    }
    await this.transition(booking.id, 'CANCELLED', { type: 'GUEST' }, 'Cancelled by the guest');
    return this.view(await this.loadDetail(booking.id));
  }

  private async findForGuest(
    reference: string,
    email: string,
    clientKey: string,
  ): Promise<BookingWithDetail> {
    this.lookupLimiter.assertAllowed(clientKey);
    const booking = await this.prisma.booking.findFirst({
      where: { reference: normaliseReference(reference), email: email.trim().toLowerCase() },
      include: { space: true, events: { orderBy: { createdAt: 'asc' } } },
    });
    if (!booking) {
      this.lookupLimiter.recordFailure(clientKey);
      // Same answer whether the reference exists or not.
      throw new DomainError('BOOKING_NOT_FOUND', NOT_FOUND_MESSAGE, HttpStatus.NOT_FOUND);
    }
    return booking;
  }

  private guestCanCancel(booking: Booking): boolean {
    if (booking.status === 'PENDING') return true;
    return booking.status === 'CONFIRMED' && fromDbDate(booking.eventDate) > this.venue.today();
  }

  // ---------------------------------------------------------------------------
  // Status transitions (guest, staff and system)
  // ---------------------------------------------------------------------------

  /**
   * Moves a booking to a new status in one transaction, with a row lock, an audit
   * event and, when confirming, auto-decline of same-date requests in other spaces.
   * Emails go out after the transaction commits.
   */
  async transition(
    bookingId: string,
    to: BookingStatus,
    actor: Actor,
    reason?: string,
  ): Promise<{ booking: BookingWithSpace; autoDeclined: BookingWithSpace[] }> {
    let result: { booking: BookingWithSpace; autoDeclined: BookingWithSpace[] };
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<{ status: BookingStatus }[]>`
          SELECT status FROM booking WHERE id = ${bookingId}::uuid FOR UPDATE`;
        if (locked.length === 0) {
          throw new DomainError('BOOKING_NOT_FOUND', 'Booking not found.', HttpStatus.NOT_FOUND);
        }
        const from = locked[0].status;
        if (!canTransition(from, to, actor.type)) {
          throw new DomainError(
            'INVALID_TRANSITION',
            `A ${from.toLowerCase()} booking cannot be moved to ${to.toLowerCase()}.`,
            HttpStatus.CONFLICT,
            { from, to },
          );
        }

        const booking = await tx.booking.update({
          where: { id: bookingId },
          data: {
            status: to,
            statusReason: to === 'DECLINED' || to === 'CANCELLED' ? (reason ?? null) : undefined,
            cancelledBy: to === 'CANCELLED' ? actor.type : undefined,
            events: {
              create: {
                type: to as 'CONFIRMED' | 'DECLINED' | 'CANCELLED' | 'COMPLETED',
                fromStatus: from,
                toStatus: to,
                actorType: actor.type,
                actorStaffId: actor.staffId ?? null,
                note: reason ?? null,
              },
            },
          },
          include: { space: true },
        });

        const autoDeclined: BookingWithSpace[] = [];
        if (to === 'CONFIRMED') {
          const others = await tx.booking.findMany({
            where: {
              eventDate: booking.eventDate,
              status: 'PENDING',
              spaceId: { not: booking.spaceId },
            },
            select: { id: true },
          });
          const note = 'The venue is booked for an exclusive event on this date.';
          for (const other of others) {
            autoDeclined.push(
              await tx.booking.update({
                where: { id: other.id },
                data: {
                  status: 'DECLINED',
                  statusReason: note,
                  events: {
                    create: {
                      type: 'DECLINED',
                      fromStatus: 'PENDING',
                      toStatus: 'DECLINED',
                      actorType: 'SYSTEM',
                      note,
                    },
                  },
                },
                include: { space: true },
              }),
            );
          }
        }
        return { booking, autoDeclined };
      });
    } catch (error) {
      const constraint = violatedConstraint(error);
      if (constraint === 'booking_exclusive_use') {
        throw new DomainError(
          'DATE_EXCLUSIVE',
          'Another space is already confirmed on this date.',
          HttpStatus.CONFLICT,
        );
      }
      if (constraint === 'booking_no_overlap') {
        throw new DomainError('SLOT_TAKEN', 'That slot is already taken.', HttpStatus.CONFLICT);
      }
      throw error;
    }

    await this.notify(result.booking);
    for (const declined of result.autoDeclined) await this.notify(declined);
    return result;
  }

  private async notify(booking: BookingWithSpace): Promise<void> {
    const data = this.mailData(booking);
    const mail =
      booking.status === 'CONFIRMED'
        ? templates.bookingConfirmed(data)
        : booking.status === 'DECLINED'
          ? templates.bookingDeclined(data)
          : booking.status === 'CANCELLED'
            ? templates.bookingCancelled(data)
            : undefined;
    if (mail) await this.mail.send(booking.email, mail);
  }

  // ---------------------------------------------------------------------------
  // Views
  // ---------------------------------------------------------------------------

  async loadDetail(id: string): Promise<BookingWithDetail> {
    return this.prisma.booking.findUniqueOrThrow({
      where: { id },
      include: { space: true, events: { orderBy: { createdAt: 'asc' } } },
    });
  }

  view(booking: BookingWithDetail): BookingViewDto {
    const confirmed = [...booking.events].reverse().find((e) => e.type === 'CONFIRMED');
    return {
      reference: booking.reference,
      status: booking.status,
      space: { slug: booking.space.slug, name: booking.space.name },
      date: fromDbDate(booking.eventDate),
      session: booking.session,
      guests: booking.guests,
      occasion: booking.occasion,
      eventName: booking.eventName,
      firstName: booking.firstName,
      lastName: booking.lastName,
      email: booking.email,
      spaceHireCents: booking.spaceHireCents,
      taxCents: booking.taxCents,
      totalCents: booking.totalCents,
      depositCents: booking.depositCents,
      currency: booking.currency,
      depositDueDate:
        booking.status === 'CONFIRMED' && confirmed
          ? addDays(todayIn(this.venue.timeZone, confirmed.createdAt), 14)
          : null,
      depositReceived: booking.depositReceivedAt !== null,
      statusReason: booking.statusReason,
      canCancel: this.guestCanCancel(booking),
      timeline: booking.events
        .filter((e) => GUEST_VISIBLE.has(e.type))
        .map((e) => ({
          type: e.type,
          at: e.createdAt.toISOString(),
          note: e.type === 'DECLINED' || e.type === 'CANCELLED' ? e.note : null,
        })),
      createdAt: booking.createdAt.toISOString(),
    };
  }

  private mailData(booking: BookingWithSpace) {
    return {
      venueName: this.venueName,
      firstName: booking.firstName,
      reference: booking.reference,
      spaceName: booking.space.name,
      dateLabel: formatDate(fromDbDate(booking.eventDate)),
      sessionLabel: SESSION_LABELS[booking.session],
      guests: booking.guests,
      totalLabel: formatMoney(booking.totalCents, booking.currency),
      depositLabel: formatMoney(booking.depositCents, booking.currency),
      statusUrl: `${this.webOrigin}/booking-status?reference=${encodeURIComponent(booking.reference)}`,
      reason: booking.statusReason,
    };
  }
}
