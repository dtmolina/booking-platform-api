import { FailureLimiter } from './failure-limiter';

describe('FailureLimiter', () => {
  let now = 0;
  const limiter = () => new FailureLimiter('LOOKUP_COOLDOWN', 5, 15 * 60_000, () => now);

  beforeEach(() => {
    now = 1_000_000;
  });

  it('allows five failures, then blocks the sixth attempt', () => {
    const l = limiter();
    for (let i = 0; i < 5; i++) {
      expect(() => l.assertAllowed('1.2.3.4')).not.toThrow();
      l.recordFailure('1.2.3.4');
    }
    expect(() => l.assertAllowed('1.2.3.4')).toThrow(/Too many attempts/);
  });

  it('keeps keys independent', () => {
    const l = limiter();
    for (let i = 0; i < 5; i++) l.recordFailure('a');
    expect(() => l.assertAllowed('b')).not.toThrow();
  });

  it('opens again after the window', () => {
    const l = limiter();
    for (let i = 0; i < 5; i++) l.recordFailure('a');
    now += 15 * 60_000;
    expect(() => l.assertAllowed('a')).not.toThrow();
  });
});
