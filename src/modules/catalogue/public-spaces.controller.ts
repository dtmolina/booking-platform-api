import { Controller, Get, Param } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { SpaceDetailDto, SpaceSummaryDto } from './catalogue.dto';
import { CatalogueService } from './catalogue.service';

@ApiTags('public')
@Controller('public/spaces')
export class PublicSpacesController {
  constructor(private readonly catalogue: CatalogueService) {}

  @Get()
  @ApiOkResponse({ type: [SpaceSummaryDto] })
  list(): Promise<SpaceSummaryDto[]> {
    return this.catalogue.listPublic();
  }

  @Get(':slug')
  @ApiOkResponse({ type: SpaceDetailDto })
  @ApiNotFoundResponse({ description: 'SPACE_NOT_FOUND' })
  get(@Param('slug') slug: string): Promise<SpaceDetailDto> {
    return this.catalogue.getPublic(slug);
  }
}
