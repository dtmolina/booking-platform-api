import type { Session } from '../../generated/prisma/enums';

export const SESSION_LABELS: Record<Session, string> = {
  DAYTIME: 'Daytime, 09:00 to 17:00',
  EVENING: 'Evening, 18:00 to 01:00',
  FULL_DAY: 'Full day, 09:00 to 01:00',
};

export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
}

/** "Sat 12 Jun 2027" for a calendar date. */
export function formatDate(isoDate: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
    .format(new Date(`${isoDate}T00:00:00Z`))
    .replace(',', '');
}
