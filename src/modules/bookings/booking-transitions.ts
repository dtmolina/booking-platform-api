import type { ActorType, BookingStatus } from '../../generated/prisma/enums';

/** Who may move a booking from one status to another. Everything else is refused. */
const ALLOWED: Partial<
  Record<BookingStatus, Partial<Record<BookingStatus, readonly ActorType[]>>>
> = {
  PENDING: {
    CONFIRMED: ['STAFF'],
    DECLINED: ['STAFF', 'SYSTEM'],
    CANCELLED: ['GUEST', 'STAFF'],
  },
  CONFIRMED: {
    CANCELLED: ['GUEST', 'STAFF'],
    COMPLETED: ['SYSTEM'],
  },
};

export function canTransition(from: BookingStatus, to: BookingStatus, actor: ActorType): boolean {
  return ALLOWED[from]?.[to]?.includes(actor) ?? false;
}

/** Statuses that hold a slot. */
export const ACTIVE_STATUSES: readonly BookingStatus[] = ['PENDING', 'CONFIRMED'];
