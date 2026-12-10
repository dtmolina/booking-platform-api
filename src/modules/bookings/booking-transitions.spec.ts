import { canTransition } from './booking-transitions';

describe('booking transitions', () => {
  it.each([
    ['PENDING', 'CONFIRMED', 'STAFF', true],
    ['PENDING', 'CONFIRMED', 'GUEST', false],
    ['PENDING', 'CONFIRMED', 'SYSTEM', false],
    ['PENDING', 'DECLINED', 'STAFF', true],
    ['PENDING', 'DECLINED', 'SYSTEM', true],
    ['PENDING', 'DECLINED', 'GUEST', false],
    ['PENDING', 'CANCELLED', 'GUEST', true],
    ['CONFIRMED', 'CANCELLED', 'GUEST', true],
    ['CONFIRMED', 'COMPLETED', 'SYSTEM', true],
    ['CONFIRMED', 'COMPLETED', 'STAFF', false],
    ['CONFIRMED', 'PENDING', 'STAFF', false],
    ['DECLINED', 'CONFIRMED', 'STAFF', false],
    ['CANCELLED', 'PENDING', 'GUEST', false],
    ['COMPLETED', 'CANCELLED', 'STAFF', false],
  ] as const)('%s to %s by %s: %s', (from, to, actor, expected) => {
    expect(canTransition(from, to, actor)).toBe(expected);
  });
});
