import { HttpError } from '../errors';

/**
 * Gift reservations stay hidden from the owner (to keep the surprise) until they are this many days old. After
 * that the owner sees which items are reserved and by whom, so a forgotten reservation does not go unnoticed.
 * The age is computed in SQL against the database clock; this is the only place the number lives (backend).
 */
export const CLAIM_REVEAL_AFTER_DAYS = 14;

export const CLAIMER_NAME_MAX = 60;

// Control (Cc), format (Cf: bidi overrides/isolates, zero-width chars, BOM, soft hyphen...), line/paragraph
// separators, private-use code points, plus fillers rendered as blanks (Hangul fillers, braille
// blank). The name is shown to the owner later, so nothing that can hide or reorder text gets in.
const FORBIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\u115F\u1160\u3164\uFFA0\u2800]/u;

/**
 * The optional name a link holder gives when reserving: trimmed; absent, null or blank -> null. A given name
 * is validated and refused with a 400 (Spanish message) when invalid.
 */
export function parseClaimerName(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') throw new HttpError(400, 'InvalidName', 'El nombre no es válido');
  const name = raw.normalize('NFC').trim();
  if (name.length === 0) return null;
  if ([...name].length > CLAIMER_NAME_MAX) {
    throw new HttpError(400, 'InvalidName', `El nombre puede tener como mucho ${CLAIMER_NAME_MAX} caracteres`);
  }
  if (FORBIDDEN.test(name)) throw new HttpError(400, 'InvalidName', 'El nombre tiene caracteres no permitidos');
  return name;
}
