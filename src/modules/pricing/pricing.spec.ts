import { quote } from './pricing';

describe('quote', () => {
  it('matches the spec example for a full-day Saturday in the Grand Hall', () => {
    expect(quote(480_000, 1000, 2500, 'USD')).toEqual({
      spaceHireCents: 480_000,
      taxCents: 48_000,
      totalCents: 528_000,
      depositCents: 132_000,
      currency: 'USD',
      taxRateBps: 1000,
      depositRateBps: 2500,
    });
  });

  it('rounds tax and deposit to the nearest cent', () => {
    const q = quote(99_995, 1000, 2500, 'USD');
    expect(q.taxCents).toBe(10_000); // 9,999.5 rounds up
    expect(q.totalCents).toBe(109_995);
    expect(q.depositCents).toBe(27_499); // 27,498.75 rounds up
  });

  it('handles a zero price and zero rates', () => {
    expect(quote(0, 1000, 2500, 'USD').totalCents).toBe(0);
    expect(quote(100_000, 0, 0, 'USD')).toMatchObject({ taxCents: 0, depositCents: 0 });
  });

  it('rejects fractional or negative amounts', () => {
    expect(() => quote(10.5, 1000, 2500, 'USD')).toThrow();
    expect(() => quote(-1, 1000, 2500, 'USD')).toThrow();
  });
});
