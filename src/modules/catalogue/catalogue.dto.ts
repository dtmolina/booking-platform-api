import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DayBand, Session, SpaceKind } from '../../generated/prisma/enums';

export class LayoutDto {
  @ApiProperty({ example: 'Banquet (rounds)' }) layout!: string;
  @ApiProperty({ example: 220 }) guests!: number;
  @ApiPropertyOptional({ example: 'With dance floor 180' }) note?: string;
}

export class SeasonDto {
  @ApiProperty({ minimum: 1, maximum: 12, example: 5 }) startMonth!: number;
  @ApiProperty({ minimum: 1, maximum: 12, example: 9 }) endMonth!: number;
}

export class SpaceSummaryDto {
  @ApiProperty({ example: 'the-grand-hall' }) slug!: string;
  @ApiProperty({ example: 'The Grand Hall' }) name!: string;
  @ApiProperty({ enum: SpaceKind, enumName: 'SpaceKind' }) kind!: SpaceKind;
  @ApiProperty({ example: 'Chandeliers, oak floors and twelve-metre ceilings.' }) summary!: string;
  @ApiProperty({ example: 220 }) maxCapacity!: number;
  @ApiProperty({ nullable: true, type: Number, example: 410 }) areaSqm!: number | null;
  @ApiProperty({ nullable: true, type: SeasonDto }) season!: SeasonDto | null;
  @ApiProperty({ description: 'Lowest rate in cents', example: 320000 }) fromPriceCents!: number;
  @ApiProperty({ example: 'USD' }) currency!: string;
}

export class RateDto {
  @ApiProperty({ enum: Session, enumName: 'Session' }) session!: Session;
  @ApiProperty({ enum: DayBand, enumName: 'DayBand' }) dayBand!: DayBand;
  @ApiProperty({ example: 480000 }) priceCents!: number;
}

export class SpaceDetailDto extends SpaceSummaryDto {
  @ApiProperty() description!: string;
  @ApiProperty({ type: [LayoutDto] }) layouts!: LayoutDto[];
  @ApiProperty({ type: [String] }) inclusions!: string[];
  @ApiProperty({ type: [RateDto], description: '9 rates: 3 sessions by 3 day bands' })
  rates!: RateDto[];
}
