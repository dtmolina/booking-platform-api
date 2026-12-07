import type { BookingStatus, Session } from '../../generated/prisma/enums';
import { CONFLICTS, IsoDate, SESSIONS, monthOf } from '../venue/venue-time';

export type SessionState = 'AVAILABLE' | 'BOOKED' | 'EXCLUSIVE' | 'CLOSED';

/** The facts about one active booking that availability needs. */
export interface ActiveBooking {
  spaceId: string;
  eventDate: IsoDate;
  session: Session;
  status: BookingStatus;
}

export interface SpaceFacts {
  id: string;
  seasonStartMonth: number | null;
  seasonEndMonth: number | null;
}

/** True when a month falls inside a season, which may wrap the year (e.g. Nov to Feb). */
export function inSeason(space: SpaceFacts, date: IsoDate): boolean {
  const { seasonStartMonth: start, seasonEndMonth: end } = space;
  if (start == null || end == null) return true;
  const month = monthOf(date);
  return start <= end ? month >= start && month <= end : month >= start || month <= end;
}

/**
 * State of each session for one space on one date, from the active bookings on that date.
 * Order of precedence: closed, then exclusive use, then the space's own bookings.
 */
export function sessionStates(
  space: SpaceFacts,
  date: IsoDate,
  bookableDate: boolean,
  bookingsOnDate: readonly ActiveBooking[],
): Record<Session, SessionState> {
  const closed = !bookableDate || !inSeason(space, date);
  const exclusiveElsewhere = bookingsOnDate.some(
    (b) => b.status === 'CONFIRMED' && b.spaceId !== space.id,
  );
  const own = bookingsOnDate.filter((b) => b.spaceId === space.id);

  const result = {} as Record<Session, SessionState>;
  for (const session of SESSIONS) {
    if (closed) result[session] = 'CLOSED';
    else if (exclusiveElsewhere) result[session] = 'EXCLUSIVE';
    else if (own.some((b) => CONFLICTS[session].includes(b.session))) result[session] = 'BOOKED';
    else result[session] = 'AVAILABLE';
  }
  return result;
}

export type DayState = 'AVAILABLE' | 'LIMITED' | 'BOOKED' | 'CLOSED';

/** Calendar day state from the three session states. */
export function dayState(states: Record<Session, SessionState>): DayState {
  const values = SESSIONS.map((s) => states[s]);
  if (values.every((v) => v === 'CLOSED')) return 'CLOSED';
  const open = values.filter((v) => v === 'AVAILABLE').length;
  if (open === SESSIONS.length) return 'AVAILABLE';
  return open > 0 ? 'LIMITED' : 'BOOKED';
}
