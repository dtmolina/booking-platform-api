import type { DayBand, Session } from '../../generated/prisma/enums';

/** A calendar date in the venue's time zone, as `YYYY-MM-DD`. */
export type IsoDate = string;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar date in `YYYY-MM-DD` form (rejects 2027-02-30). */
export function isIsoDate(value: string): value is IsoDate {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

function parts(date: IsoDate): [number, number, number] {
  const m = ISO_DATE.exec(date);
  if (!m) throw new Error(`Not an ISO date: ${date}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Session start and end hours on the event date; 25 means 01:00 the next day. */
export const SESSION_HOURS: Record<Session, readonly [number, number]> = {
  DAYTIME: [9, 17],
  EVENING: [18, 25],
  FULL_DAY: [9, 25],
};

export const SESSIONS: readonly Session[] = ['DAYTIME', 'EVENING', 'FULL_DAY'];

/** Sessions on the same date that overlap each session (an evening never reaches 09:00). */
export const CONFLICTS: Record<Session, readonly Session[]> = {
  DAYTIME: ['DAYTIME', 'FULL_DAY'],
  EVENING: ['EVENING', 'FULL_DAY'],
  FULL_DAY: ['DAYTIME', 'EVENING', 'FULL_DAY'],
};

/** Day of week for a calendar date: 0 Sunday to 6 Saturday. */
export function dayOfWeek(date: IsoDate): number {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Rate band from the spec: Mon to Thu, Fri and Sun, Saturday. */
export function dayBand(date: IsoDate): DayBand {
  const dow = dayOfWeek(date);
  if (dow === 6) return 'SATURDAY';
  if (dow === 5 || dow === 0) return 'FRI_SUN';
  return 'MON_THU';
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function addMonths(date: IsoDate, months: number): IsoDate {
  const [y, m, d] = parts(date);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

export function monthOf(date: IsoDate): number {
  return parts(date)[1];
}

/** Every date of a `YYYY-MM` month. */
export function datesOfMonth(month: string): IsoDate[] {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) =>
    new Date(Date.UTC(y, m - 1, i + 1)).toISOString().slice(0, 10),
  );
}

/** The `Date` Prisma stores in a `date` column for a calendar date. */
export function toDbDate(date: IsoDate): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

export function fromDbDate(value: Date): IsoDate {
  return value.toISOString().slice(0, 10);
}

/** Today's calendar date in a time zone. */
export function todayIn(timeZone: string, now: Date = new Date()): IsoDate {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Offset of a time zone from UTC at an instant, in milliseconds. */
function zoneOffset(instant: number, timeZone: string): number {
  const fields = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(instant));
  const get = (type: string) => Number(fields.find((f) => f.type === type)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** The UTC instant of a wall-clock hour on a date in a time zone (hour 25 = 01:00 next day). */
export function zonedTime(date: IsoDate, hour: number, timeZone: string): Date {
  const [y, m, d] = parts(date);
  const guess = Date.UTC(y, m - 1, d, hour);
  // Two passes settle the offset correctly across daylight-saving changes.
  const first = guess - zoneOffset(guess, timeZone);
  const second = guess - zoneOffset(first, timeZone);
  return new Date(second);
}

/** Start and end instants of a session on a date in the venue time zone. */
export function sessionWindow(
  date: IsoDate,
  session: Session,
  timeZone: string,
): { startsAt: Date; endsAt: Date } {
  const [start, end] = SESSION_HOURS[session];
  return { startsAt: zonedTime(date, start, timeZone), endsAt: zonedTime(date, end, timeZone) };
}
