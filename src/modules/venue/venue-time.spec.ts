import {
  CONFLICTS,
  addDays,
  addMonths,
  datesOfMonth,
  dayBand,
  isIsoDate,
  sessionWindow,
  todayIn,
  zonedTime,
} from './venue-time';

describe('venue time', () => {
  it('validates calendar dates', () => {
    expect(isIsoDate('2027-06-13')).toBe(true);
    expect(isIsoDate('2027-02-29')).toBe(false);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2027-6-13')).toBe(false);
    expect(isIsoDate('13/06/2027')).toBe(false);
  });

  it('maps dates to the spec rate bands', () => {
    expect(dayBand('2027-06-07')).toBe('MON_THU'); // Monday
    expect(dayBand('2027-06-10')).toBe('MON_THU'); // Thursday
    expect(dayBand('2027-06-11')).toBe('FRI_SUN'); // Friday
    expect(dayBand('2027-06-12')).toBe('SATURDAY');
    expect(dayBand('2027-06-13')).toBe('FRI_SUN'); // Sunday
  });

  it('adds days and months across boundaries', () => {
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2026-12-08', 24)).toBe('2028-12-08');
  });

  it('lists the dates of a month', () => {
    expect(datesOfMonth('2028-02')).toHaveLength(29);
    expect(datesOfMonth('2027-06')[0]).toBe('2027-06-01');
  });

  it('converts venue wall-clock times to UTC, including daylight saving', () => {
    expect(zonedTime('2027-06-12', 9, 'America/New_York').toISOString()).toBe(
      '2027-06-12T13:00:00.000Z',
    );
    expect(zonedTime('2027-01-12', 9, 'America/New_York').toISOString()).toBe(
      '2027-01-12T14:00:00.000Z',
    );
    expect(zonedTime('2027-06-12', 9, 'Asia/Manila').toISOString()).toBe(
      '2027-06-12T01:00:00.000Z',
    );
    // The night clocks go forward (14 Mar 2027 in New York): 01:00 next day is still EST.
    expect(zonedTime('2027-03-13', 25, 'America/New_York').toISOString()).toBe(
      '2027-03-14T06:00:00.000Z',
    );
  });

  it('ends the evening session at 01:00 the next day', () => {
    const w = sessionWindow('2027-06-12', 'EVENING', 'UTC');
    expect(w.startsAt.toISOString()).toBe('2027-06-12T18:00:00.000Z');
    expect(w.endsAt.toISOString()).toBe('2027-06-13T01:00:00.000Z');
  });

  it('knows which sessions overlap', () => {
    expect(CONFLICTS.FULL_DAY).toEqual(['DAYTIME', 'EVENING', 'FULL_DAY']);
    expect(CONFLICTS.DAYTIME).not.toContain('EVENING');
  });

  it("returns today's date in the venue time zone", () => {
    const instant = new Date('2026-12-07T20:00:00Z');
    expect(todayIn('UTC', instant)).toBe('2026-12-07');
    expect(todayIn('Asia/Manila', instant)).toBe('2026-12-08');
  });
});
