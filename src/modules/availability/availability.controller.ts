import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  AvailabilityQueryDto,
  CalendarDto,
  CalendarQueryDto,
  DayAvailabilityDto,
  QuoteDto,
  QuoteRequestDto,
} from './availability.dto';
import { AvailabilityService } from './availability.service';

@ApiTags('public')
@Controller('public')
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  @Get('availability')
  @ApiOkResponse({ type: DayAvailabilityDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED, INVALID_DATE or DATE_OUT_OF_RANGE' })
  forDate(@Query() query: AvailabilityQueryDto): Promise<DayAvailabilityDto> {
    return this.availability.forDate(query.date, query.guests, query.space);
  }

  @Get('availability/calendar')
  @ApiOkResponse({ type: CalendarDto })
  @ApiNotFoundResponse({ description: 'SPACE_NOT_FOUND' })
  calendar(@Query() query: CalendarQueryDto): Promise<CalendarDto> {
    return this.availability.calendar(query.space, query.month);
  }

  @Post('quotes')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: QuoteDto })
  @ApiBadRequestResponse({
    description: 'VALIDATION_FAILED, DATE_OUT_OF_RANGE, GUESTS_OVER_CAPACITY or OUT_OF_SEASON',
  })
  quote(@Body() body: QuoteRequestDto): Promise<QuoteDto> {
    return this.availability.quote(body);
  }
}
