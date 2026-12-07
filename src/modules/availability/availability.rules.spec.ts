import { ActiveBooking, dayState, inSeason, sessionStates } from './availability.rules';

const hall = { id: 'hall', seasonStartMonth: null, seasonEndMonth: null };
const lawns = { id: 'lawns', seasonStartMonth: 5, seasonEndMonth: 9 };
const date = '2027-06-12';
const b = (
  spaceId: string,
  session: ActiveBooking['session'],
  status: ActiveBooking['status'] = 'PENDING',
): ActiveBooking => ({
  spaceId,
  eventDate: date,
  session,
  status,
});

describe('availability rules', () => {
  it('opens every session on a free date', () => {
    expect(sessionStates(hall, date, true, [])).toEqual({
      DAYTIME: 'AVAILABLE',
      EVENING: 'AVAILABLE',
      FULL_DAY: 'AVAILABLE',
    });
  });

  it('blocks overlapping sessions for a pending booking in the same space', () => {
    expect(sessionStates(hall, date, true, [b('hall', 'EVENING')])).toEqual({
      DAYTIME: 'AVAILABLE',
      EVENING: 'BOOKED',
      FULL_DAY: 'BOOKED',
    });
    expect(sessionStates(hall, date, true, [b('hall', 'FULL_DAY')])).toEqual({
      DAYTIME: 'BOOKED',
      EVENING: 'BOOKED',
      FULL_DAY: 'BOOKED',
    });
  });

  it('applies exclusive use only for confirmed bookings in another space', () => {
    expect(sessionStates(hall, date, true, [b('library', 'DAYTIME', 'CONFIRMED')]).EVENING).toBe(
      'EXCLUSIVE',
    );
    expect(sessionStates(hall, date, true, [b('library', 'DAYTIME', 'PENDING')]).EVENING).toBe(
      'AVAILABLE',
    );
  });

  it('closes dates outside the bookable range or season', () => {
    expect(sessionStates(hall, date, false, []).DAYTIME).toBe('CLOSED');
    expect(sessionStates(lawns, '2027-10-01', true, []).DAYTIME).toBe('CLOSED');
    expect(sessionStates(lawns, '2027-09-30', true, []).DAYTIME).toBe('AVAILABLE');
  });

  it('handles seasons that wrap the year end', () => {
    const winter = { id: 'w', seasonStartMonth: 11, seasonEndMonth: 2 };
    expect(inSeason(winter, '2027-12-15')).toBe(true);
    expect(inSeason(winter, '2027-01-15')).toBe(true);
    expect(inSeason(winter, '2027-06-15')).toBe(false);
  });

  it('summarises a calendar day', () => {
    expect(dayState(sessionStates(hall, date, true, []))).toBe('AVAILABLE');
    expect(dayState(sessionStates(hall, date, true, [b('hall', 'DAYTIME')]))).toBe('LIMITED');
    expect(dayState(sessionStates(hall, date, true, [b('hall', 'FULL_DAY')]))).toBe('BOOKED');
    expect(dayState(sessionStates(hall, date, false, []))).toBe('CLOSED');
  });
});
