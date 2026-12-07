import { Global, Module } from '@nestjs/common';
import { VenueService } from './venue.service';

@Global()
@Module({ providers: [VenueService], exports: [VenueService] })
export class VenueModule {}
