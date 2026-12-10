import { newReference, normaliseReference } from './reference';

describe('booking reference', () => {
  it('matches the database format', () => {
    for (let i = 0; i < 500; i++) expect(newReference()).toMatch(/^EV-[A-HJ-NP-Z2-9]{6}$/);
  });

  it('is effectively unique', () => {
    const refs = new Set(Array.from({ length: 2000 }, newReference));
    expect(refs.size).toBeGreaterThan(1995);
  });

  it('normalises user input', () => {
    expect(normaliseReference('  ev-7k4m2q ')).toBe('EV-7K4M2Q');
  });
});
