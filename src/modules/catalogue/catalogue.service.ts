import { HttpStatus, Injectable } from '@nestjs/common';
import { DomainError } from '../../common/errors';
import type { Space, SpaceRate } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { VenueService } from '../venue/venue.service';
import { LayoutDto, SpaceDetailDto, SpaceSummaryDto } from './catalogue.dto';

const SESSION_ORDER = { DAYTIME: 0, EVENING: 1, FULL_DAY: 2 } as const;
const BAND_ORDER = { MON_THU: 0, FRI_SUN: 1, SATURDAY: 2 } as const;

export type SpaceWithRates = Space & { rates: SpaceRate[] };

@Injectable()
export class CatalogueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly venue: VenueService,
  ) {}

  /** Active spaces in display order, with their rates. */
  async activeSpaces(): Promise<SpaceWithRates[]> {
    return this.prisma.space.findMany({
      where: { active: true },
      include: { rates: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async activeSpaceBySlug(slug: string): Promise<SpaceWithRates> {
    const space = await this.prisma.space.findFirst({
      where: { slug, active: true },
      include: { rates: true },
    });
    if (!space) {
      throw new DomainError(
        'SPACE_NOT_FOUND',
        'We could not find that space.',
        HttpStatus.NOT_FOUND,
      );
    }
    return space;
  }

  async listPublic(): Promise<SpaceSummaryDto[]> {
    return (await this.activeSpaces()).map((s) => this.toSummary(s));
  }

  async getPublic(slug: string): Promise<SpaceDetailDto> {
    const space = await this.activeSpaceBySlug(slug);
    return {
      ...this.toSummary(space),
      description: space.description,
      layouts: space.layouts as unknown as LayoutDto[],
      inclusions: space.inclusions,
      rates: [...space.rates]
        .sort(
          (a, b) =>
            SESSION_ORDER[a.session] - SESSION_ORDER[b.session] ||
            BAND_ORDER[a.dayBand] - BAND_ORDER[b.dayBand],
        )
        .map((r) => ({ session: r.session, dayBand: r.dayBand, priceCents: r.priceCents })),
    };
  }

  toSummary(space: SpaceWithRates): SpaceSummaryDto {
    return {
      slug: space.slug,
      name: space.name,
      kind: space.kind,
      summary: space.summary,
      maxCapacity: space.maxCapacity,
      areaSqm: space.areaSqm,
      season:
        space.seasonStartMonth && space.seasonEndMonth
          ? { startMonth: space.seasonStartMonth, endMonth: space.seasonEndMonth }
          : null,
      fromPriceCents: space.rates.length ? Math.min(...space.rates.map((r) => r.priceCents)) : 0,
      currency: this.venue.currency,
    };
  }
}
