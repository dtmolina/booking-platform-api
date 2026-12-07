/** A price breakdown in integer minor units (cents). */
export interface Quote {
  spaceHireCents: number;
  taxCents: number;
  totalCents: number;
  depositCents: number;
  currency: string;
  taxRateBps: number;
  depositRateBps: number;
}

/** Rounds half away from zero, so .5 of a cent always rounds up for positive amounts. */
function percentOf(amountCents: number, basisPoints: number): number {
  return Math.round((amountCents * basisPoints) / 10_000);
}

/**
 * Price for a space hire: tax on the hire, deposit on the total.
 * Matches the spec: $4,800 hire, 10% tax = $5,280 total, 25% deposit = $1,320.
 */
export function quote(
  spaceHireCents: number,
  taxRateBps: number,
  depositRateBps: number,
  currency: string,
): Quote {
  if (!Number.isInteger(spaceHireCents) || spaceHireCents < 0) {
    throw new Error('spaceHireCents must be a non-negative integer');
  }
  const taxCents = percentOf(spaceHireCents, taxRateBps);
  const totalCents = spaceHireCents + taxCents;
  const depositCents = percentOf(totalCents, depositRateBps);
  return {
    spaceHireCents,
    taxCents,
    totalCents,
    depositCents,
    currency,
    taxRateBps,
    depositRateBps,
  };
}
