import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { DayBand, Session, SpaceKind } from '../../generated/prisma/enums';
import { LayoutDto } from '../catalogue/catalogue.dto';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export class AvailabilityQueryDto {
  @ApiProperty({ example: '2027-06-12', description: 'Event date, YYYY-MM-DD' })
  @Matches(ISO_DATE, { message: 'date must be YYYY-MM-DD' })
  date!: string;

  @ApiPropertyOptional({ example: 120, minimum: 1, maximum: 1000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  guests?: number;

  @ApiPropertyOptional({ example: 'the-grand-hall', description: 'Limit to one space' })
  @IsOptional()
  @IsString()
  @Matches(SLUG, { message: 'space must be a space slug' })
  space?: string;
}

export class CalendarQueryDto {
  @ApiProperty({ example: 'the-grand-hall' })
  @IsString()
  @Matches(SLUG, { message: 'space must be a space slug' })
  space!: string;

  @ApiProperty({ example: '2027-06', description: 'Month, YYYY-MM' })
  @Matches(ISO_MONTH, { message: 'month must be YYYY-MM' })
  month!: string;
}

export class QuoteRequestDto {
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
}

export const SESSION_STATES = ['AVAILABLE', 'BOOKED', 'EXCLUSIVE', 'CLOSED'] as const;
export const SPACE_STATES = ['AVAILABLE', 'UNAVAILABLE', 'TOO_SMALL', 'OUT_OF_SEASON'] as const;
export const DAY_STATES = ['AVAILABLE', 'LIMITED', 'BOOKED', 'CLOSED'] as const;

export class SessionAvailabilityDto {
  @ApiProperty({ enum: Session, enumName: 'Session' }) session!: Session;
  @ApiProperty({ enum: SESSION_STATES, enumName: 'SessionState' })
  state!: (typeof SESSION_STATES)[number];
  @ApiProperty({ example: 480000 }) priceCents!: number;
}

export class SpaceAvailabilityDto {
  @ApiProperty({ example: 'the-grand-hall' }) slug!: string;
  @ApiProperty({ example: 'The Grand Hall' }) name!: string;
  @ApiProperty({ enum: SpaceKind, enumName: 'SpaceKind' }) kind!: SpaceKind;
  @ApiProperty() summary!: string;
  @ApiProperty({ example: 220 }) maxCapacity!: number;
  @ApiProperty({ type: [LayoutDto] }) layouts!: LayoutDto[];
  @ApiProperty({
    enum: SPACE_STATES,
    enumName: 'SpaceState',
    description:
      'AVAILABLE when at least one session is open; TOO_SMALL when guests exceed capacity.',
  })
  state!: (typeof SPACE_STATES)[number];
  @ApiProperty({ type: [SessionAvailabilityDto] }) sessions!: SessionAvailabilityDto[];
  @ApiProperty({
    type: [String],
    description: 'Up to 3 nearby dates with an open session, when this date is unavailable',
  })
  nearestFreeDates!: string[];
}

export class DayAvailabilityDto {
  @ApiProperty({ example: '2027-06-12' }) date!: string;
  @ApiPropertyOptional({ example: 120 }) guests?: number;
  @ApiProperty({ enum: DayBand, enumName: 'DayBand' }) dayBand!: DayBand;
  @ApiProperty({ example: 'USD' }) currency!: string;
  @ApiProperty({ type: [SpaceAvailabilityDto] }) spaces!: SpaceAvailabilityDto[];
}

export class CalendarSessionsDto {
  @ApiProperty() DAYTIME!: boolean;
  @ApiProperty() EVENING!: boolean;
  @ApiProperty() FULL_DAY!: boolean;
}

export class CalendarDayDto {
  @ApiProperty({ example: '2027-06-12' }) date!: string;
  @ApiProperty({ enum: DAY_STATES, enumName: 'DayState' }) state!: (typeof DAY_STATES)[number];
  @ApiProperty({ type: CalendarSessionsDto, description: 'Which sessions can be requested' })
  sessions!: CalendarSessionsDto;
}

export class CalendarDto {
  @ApiProperty({ example: 'the-grand-hall' }) space!: string;
  @ApiProperty({ example: '2027-06' }) month!: string;
  @ApiProperty({ example: '2026-12-09' }) firstBookableDate!: string;
  @ApiProperty({ example: '2028-12-08' }) lastBookableDate!: string;
  @ApiProperty({ type: [CalendarDayDto] }) days!: CalendarDayDto[];
}

export class QuoteDto {
  @ApiProperty({ example: 'the-grand-hall' }) space!: string;
  @ApiProperty({ example: '2027-06-12' }) date!: string;
  @ApiProperty({ enum: Session, enumName: 'Session' }) session!: Session;
  @ApiProperty({ enum: DayBand, enumName: 'DayBand' }) dayBand!: DayBand;
  @ApiProperty({ example: 120 }) guests!: number;
  @ApiProperty({ description: 'Whether the session can be requested right now' })
  available!: boolean;
  @ApiProperty({ example: 480000 }) spaceHireCents!: number;
  @ApiProperty({ example: 48000 }) taxCents!: number;
  @ApiProperty({ example: 528000 }) totalCents!: number;
  @ApiProperty({ example: 132000 }) depositCents!: number;
  @ApiProperty({ example: 'USD' }) currency!: string;
  @ApiProperty({ example: 1000, description: 'Tax rate in basis points' }) taxRateBps!: number;
  @ApiProperty({ example: 2500, description: 'Deposit rate in basis points' })
  depositRateBps!: number;
}
