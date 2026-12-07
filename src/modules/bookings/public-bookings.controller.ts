import { Body, Controller, Headers, HttpCode, HttpStatus, Ip, Param, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { DomainError } from '../../common/errors';
import { BookingViewDto, CreateBookingDto, GuestCancelDto, LookupBookingDto } from './bookings.dto';
import { BookingsService } from './bookings.service';

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,64}$/;
const HOUR = 60 * 60_000;

@ApiTags('public')
@Controller('public/bookings')
export class PublicBookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: HOUR } })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'A random key per submit; repeating it returns the same booking',
  })
  @ApiCreatedResponse({ type: BookingViewDto })
  @ApiBadRequestResponse({
    description: 'VALIDATION_FAILED, DATE_OUT_OF_RANGE, GUESTS_OVER_CAPACITY',
  })
  @ApiConflictResponse({ description: 'SLOT_TAKEN or DATE_EXCLUSIVE' })
  @ApiTooManyRequestsResponse({ description: 'RATE_LIMITED' })
  create(
    @Body() body: CreateBookingDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<BookingViewDto> {
    if (idempotencyKey !== undefined && !IDEMPOTENCY_KEY.test(idempotencyKey)) {
      throw new DomainError(
        'VALIDATION_FAILED',
        'Idempotency-Key must be 8 to 64 letters, digits, dashes or underscores.',
      );
    }
    return this.bookings.create(body, idempotencyKey);
  }

  @Post('lookup')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 15 * 60_000 } })
  @ApiOkResponse({ type: BookingViewDto })
  @ApiNotFoundResponse({ description: 'BOOKING_NOT_FOUND (same answer for any mismatch)' })
  @ApiTooManyRequestsResponse({ description: 'LOOKUP_COOLDOWN after 5 failures in 15 minutes' })
  lookup(@Body() body: LookupBookingDto, @Ip() ip: string): Promise<BookingViewDto> {
    return this.bookings.lookup(body.reference, body.email, ip);
  }

  @Post(':reference/cancel')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 15 * 60_000 } })
  @ApiOkResponse({ type: BookingViewDto })
  @ApiNotFoundResponse({ description: 'BOOKING_NOT_FOUND' })
  @ApiConflictResponse({ description: 'CANNOT_CANCEL' })
  cancel(
    @Param('reference') reference: string,
    @Body() body: GuestCancelDto,
    @Ip() ip: string,
  ): Promise<BookingViewDto> {
    if (!/^EV-[A-Za-z0-9]{6}$/i.test(reference.trim())) {
      throw new DomainError(
        'BOOKING_NOT_FOUND',
        "We couldn't find a booking with those details.",
        HttpStatus.NOT_FOUND,
      );
    }
    return this.bookings.cancelByGuest(reference, body.email, ip);
  }
}
