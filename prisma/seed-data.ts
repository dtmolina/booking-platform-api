import type { DayBand, Session, SpaceKind } from '../src/generated/prisma/enums';

/** Sample content from the design spec (neutral, brand-free). Prices in whole dollars. */
export interface SeedSpace {
  slug: string;
  name: string;
  kind: SpaceKind;
  summary: string;
  description: string;
  maxCapacity: number;
  areaSqm: number | null;
  layouts: { layout: string; guests: number; note?: string }[];
  inclusions: string[];
  season: [number, number] | null;
  /** [session][day band] in dollars: Mon–Thu, Fri & Sun, Saturday. */
  rates: Record<Session, Record<DayBand, number>>;
}

const band = (monThu: number, friSun: number, saturday: number) => ({
  MON_THU: monThu,
  FRI_SUN: friSun,
  SATURDAY: saturday,
});

export const seedSpaces: SeedSpace[] = [
  {
    slug: 'the-grand-hall',
    name: 'The Grand Hall',
    kind: 'INDOOR',
    summary: 'Chandeliers, oak floors and twelve-metre ceilings.',
    description:
      'Chandeliers, oak floors and twelve-metre ceilings. The hall opens onto the terrace for drinks receptions and has its own bar, dance floor and green room.',
    maxCapacity: 220,
    areaSqm: 410,
    layouts: [
      { layout: 'Banquet (rounds)', guests: 220, note: 'With dance floor 180' },
      { layout: 'Theatre', guests: 250, note: 'Stage included' },
      { layout: 'Reception (standing)', guests: 300 },
      { layout: 'Cabaret', guests: 160 },
    ],
    inclusions: [
      'Tables, chairs and linens',
      'Dance floor and staging',
      'House PA and lighting',
      'Step-free access, hearing loop',
    ],
    season: null,
    rates: {
      DAYTIME: band(3200, 3600, 4000),
      EVENING: band(3600, 4200, 4500),
      FULL_DAY: band(4200, 4600, 4800),
    },
  },
  {
    slug: 'the-garden-terrace',
    name: 'The Garden Terrace',
    kind: 'OUTDOOR',
    summary: 'Open-air terrace above the lawns.',
    description:
      'An open-air terrace above the lawns with a retractable canopy, made for ceremonies, sunset drinks and long summer dinners.',
    maxCapacity: 120,
    areaSqm: 260,
    layouts: [
      { layout: 'Ceremony', guests: 120 },
      { layout: 'Reception (standing)', guests: 150 },
      { layout: 'Banquet (long tables)', guests: 100 },
    ],
    inclusions: ['Retractable canopy', 'Festoon lighting', 'Patio heaters', 'Step-free access'],
    season: null,
    rates: {
      DAYTIME: band(1800, 2000, 2200),
      EVENING: band(2000, 2200, 2400),
      FULL_DAY: band(2600, 2800, 3000),
    },
  },
  {
    slug: 'the-library',
    name: 'The Library',
    kind: 'INDOOR',
    summary: 'An intimate room for dinners and meetings.',
    description:
      'A book-lined room with an open fire and garden views, suited to private dinners, board meetings and small celebrations.',
    maxCapacity: 60,
    areaSqm: 120,
    layouts: [
      { layout: 'Banquet', guests: 60 },
      { layout: 'Boardroom', guests: 24 },
      { layout: 'Reception (standing)', guests: 80 },
    ],
    inclusions: [
      'Screen and video conferencing',
      'Open fire',
      'Private entrance',
      'Step-free access',
    ],
    season: null,
    rates: {
      DAYTIME: band(950, 1100, 1250),
      EVENING: band(1100, 1250, 1400),
      FULL_DAY: band(1500, 1650, 1800),
    },
  },
  {
    slug: 'the-lawns',
    name: 'The Lawns',
    kind: 'OUTDOOR',
    summary: 'Marquee-ready grounds for summer parties.',
    description:
      'Landscaped lawns running down to the river, ready for a marquee of up to 300 guests. Available from May to September.',
    maxCapacity: 300,
    areaSqm: 1800,
    layouts: [
      { layout: 'Marquee banquet', guests: 300 },
      { layout: 'Reception (standing)', guests: 400 },
    ],
    inclusions: ['Marquee hard standing', 'Power and water points', 'Garden lighting'],
    season: [5, 9],
    rates: {
      DAYTIME: band(2400, 2700, 3000),
      EVENING: band(2800, 3100, 3400),
      FULL_DAY: band(3400, 3700, 4000),
    },
  },
];
