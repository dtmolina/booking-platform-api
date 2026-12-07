import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { BookingEventType, BookingStatus, Occasion, Session } from '../../generated/prisma/enums';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimOrUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value;
const lower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** 7 to 20 digits, optionally starting with +, with spaces or dashes between. */
const PHONE = /^\+?(?:[0-9][ -]?){6,19}[0-9]$/;
const REFERENCE = /^EV-[A-Z0-9]{6}$/;

export class CreateBookingDto {
  @ApiProperty({ example: 'the-grand-hall' })
  @IsString()
  @Matches(SLUG, { message: 'space must be a space slug' })
  space!: string;

  @ApiProperty({ example: '2027-06-12' })
  @Matches(ISO_DATE, { message: 'date must be YYYY-MM-DD' })
  date!: string;

  @ApiProperty({ enum: Session, enumName: 'Session' })
  @IsEnum(Session)
  session!: Session;

  @ApiProperty({ example: 120, minimum: 1, maximum: 1000 })
  @IsInt()
  @Min(1)
  @Max(1000)
  guests!: number;

  @ApiProperty({ enum: Occasion, enumName: 'Occasion' })
  @IsEnum(Occasion)
  occasion!: Occasion;

  @ApiProperty({ example: 'Alex', maxLength: 80 })
  @Transform(trim)
  @IsString()
  @Length(1, 80)
  firstName!: string;

  @ApiProperty({ example: 'Morgan', maxLength: 80 })
  @Transform(trim)
  @IsString()
  @Length(1, 80)
  lastName!: string;

  @ApiProperty({ example: 'alex.morgan@example.com', maxLength: 254 })
  @Transform(lower)
  @IsEmail({}, { message: 'Enter an email address like name@example.com' })
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: '+00 7000 000000' })
  @Transform(trim)
  @IsString()
  @Matches(PHONE, { message: 'Enter a phone number of 7 to 20 digits' })
  phone!: string;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(120)
  company?: string;

  @ApiPropertyOptional({ example: 'Morgan & Lee wedding', maxLength: 120 })
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(120)
  eventName?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiProperty({ description: 'Must be true: the guest accepts the booking terms' })
  @IsBoolean()
  @Equals(true, { message: 'Please accept the booking terms' })
  acceptTerms!: boolean;
}

export class LookupBookingDto {
  @ApiProperty({ example: 'EV-7K4M2Q' })
  @Transform(upper)
  @IsString()
  @Matches(REFERENCE, { message: 'Enter the reference from your email, like EV-7K4M2Q' })
  reference!: string;

  @ApiProperty({ example: 'alex.morgan@example.com' })
  @Transform(lower)
  @IsEmail({}, { message: 'Enter an email address like name@example.com' })
  @MaxLength(254)
  email!: string;
}

export class GuestCancelDto {
  @ApiProperty({ example: 'alex.morgan@example.com' })
  @Transform(lower)
  @IsEmail({}, { message: 'Enter an email address like name@example.com' })
  @MaxLength(254)
  email!: string;
}

export class SpaceRefDto {
  @ApiProperty({ example: 'the-grand-hall' }) slug!: string;
  @ApiProperty({ example: 'The Grand Hall' }) name!: string;
}

export class TimelineEntryDto {
  @ApiProperty({ enum: BookingEventType, enumName: 'BookingEventType' })
  type!: BookingEventType;
  @ApiProperty({ example: '2027-02-18T10:15:00.000Z' }) at!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) note?: string | null;
}

/** What a guest sees about their own booking. */
export class BookingViewDto {
  @ApiProperty({ example: 'EV-7K4M2Q' }) reference!: string;
  @ApiProperty({ enum: BookingStatus, enumName: 'BookingStatus' }) status!: BookingStatus;
  @ApiProperty({ type: SpaceRefDto }) space!: SpaceRefDto;
  @ApiProperty({ example: '2027-06-12' }) date!: string;
  @ApiProperty({ enum: Session, enumName: 'Session' }) session!: Session;
  @ApiProperty({ example: 120 }) guests!: number;
  @ApiProperty({ enum: Occasion, enumName: 'Occasion' }) occasion!: Occasion;
  @ApiProperty({ nullable: true, type: String }) eventName!: string | null;
  @ApiProperty({ example: 'Alex' }) firstName!: string;
  @ApiProperty({ example: 'Morgan' }) lastName!: string;
  @ApiProperty({ example: 'alex.morgan@example.com' }) email!: string;
  @ApiProperty({ example: 480000 }) spaceHireCents!: number;
  @ApiProperty({ example: 48000 }) taxCents!: number;
  @ApiProperty({ example: 528000 }) totalCents!: number;
  @ApiProperty({ example: 132000 }) depositCents!: number;
  @ApiProperty({ example: 'USD' }) currency!: string;
  @ApiProperty({ nullable: true, type: String, description: 'Confirmation date + 14 days' })
  depositDueDate!: string | null;
  @ApiProperty() depositReceived!: boolean;
  @ApiProperty({ nullable: true, type: String, description: 'Decline or cancellation reason' })
  statusReason!: string | null;
  @ApiProperty({ description: 'Whether the guest can cancel now' }) canCancel!: boolean;
  @ApiProperty({ type: [TimelineEntryDto] }) timeline!: TimelineEntryDto[];
  @ApiProperty({ example: '2027-02-18T10:15:00.000Z' }) createdAt!: string;
}
