import { HttpStatus } from '@nestjs/common';
import { DomainError } from '../errors';

interface Window {
  failures: number;
  resetAt: number;
}

/**
 * Counts failed attempts per key (for example, per IP) in a fixed window and blocks
 * further attempts once the limit is reached. In memory: correct for one API
 * instance, which is what the demo runs. Several instances would need Redis.
 */
export class FailureLimiter {
  private readonly windows = new Map<string, Window>();

  constructor(
    private readonly code: string,
    private readonly maxFailures: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Throws 429 while the key has used up its failures in the current window. */
  assertAllowed(key: string): void {
    const w = this.current(key);
    if (w && w.failures >= this.maxFailures) {
      const retryAfterSeconds = Math.ceil((w.resetAt - this.now()) / 1000);
      throw new DomainError(
        this.code,
        'Too many attempts. Please wait a few minutes and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
        { retryAfterSeconds },
      );
    }
  }

  recordFailure(key: string): void {
    const w = this.current(key);
    if (w) w.failures += 1;
    else this.windows.set(key, { failures: 1, resetAt: this.now() + this.windowMs });
    this.prune();
  }

  private current(key: string): Window | undefined {
    const w = this.windows.get(key);
    if (w && w.resetAt <= this.now()) {
      this.windows.delete(key);
      return undefined;
    }
    return w;
  }

  private prune(): void {
    if (this.windows.size < 10_000) return;
    const now = this.now();
    for (const [key, w] of this.windows) if (w.resetAt <= now) this.windows.delete(key);
  }
}
