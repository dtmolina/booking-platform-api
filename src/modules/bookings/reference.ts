import { randomInt } from 'node:crypto';

/** No 0, O, 1 or I, so references read clearly over the phone. */
export const REFERENCE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** "EV-" plus 6 random characters: about one billion possibilities. */
export function newReference(): string {
  let out = 'EV-';
  for (let i = 0; i < 6; i++) out += REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)];
  return out;
}

export function normaliseReference(value: string): string {
  return value.trim().toUpperCase();
}
