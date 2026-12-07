import { Module } from '@nestjs/common';
import { CatalogueService } from './catalogue.service';
import { PublicSpacesController } from './public-spaces.controller';

@Module({
  controllers: [PublicSpacesController],
  providers: [CatalogueService],
  exports: [CatalogueService],
})
export class CatalogueModule {}
