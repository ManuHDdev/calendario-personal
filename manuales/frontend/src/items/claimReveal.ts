/**
 * Gift reservations: the reserver's optional name (validated like the backend, remembered in this browser) and
 * the badge the owner sees once a reservation is old enough. The server decides what is old enough
 * (backend/src/domain/claims.ts, CLAIM_REVEAL_AFTER_DAYS) and only ever sends those; this copy of the number
 * is for UI text only.
 */
export const CLAIM_REVEAL_AFTER_DAYS = 14;
export const CLAIMER_NAME_MAX = 60;

/** A reservation the owner may see: at least CLAIM_REVEAL_AFTER_DAYS old (filtered server-side). */
export interface RevealedClaim {
  itemId: string;
  name: string | null;
  linkLabel: string | null;
  linkRevoked: boolean;
  reservedAt: string;
}

// Same rule as the backend (domain/claims.ts): control, format (bidi, zero-width, BOM...), line/paragraph
// separators, private use, and fillers that render as blanks.
const FORBIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}ᅟᅠㅤﾠ⠀]/u;

export type NameCheck = { ok: true; name: string | null } | { ok: false; error: string };

/** Blank -> no name (allowed). Otherwise trimmed, at most 60 characters, no invisible/control characters. */
export function checkClaimerName(raw: string): NameCheck {
  const name = raw.normalize('NFC').trim();
  if (!name) return { ok: true, name: null };
  if ([...name].length > CLAIMER_NAME_MAX) return { ok: false, error: `Como mucho ${CLAIMER_NAME_MAX} caracteres.` };
  if (FORBIDDEN.test(name)) return { ok: false, error: 'El nombre tiene caracteres no permitidos.' };
  return { ok: true, name };
}

/** The last name used to reserve in this browser (any list), to prefill the dialog. */
const NAME_KEY = 'manuales.claimerName';

export function loadClaimerName(): string {
  try {
    return window.localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveClaimerName(name: string | null): void {
  try {
    if (name) window.localStorage.setItem(NAME_KEY, name);
    else window.localStorage.removeItem(NAME_KEY);
  } catch {
    /* storage unavailable: nothing to remember */
  }
}

const DAY_MS = 86_400_000;

export function daysAgo(iso: string, now: number = Date.now()): string {
  const days = Math.max(0, Math.floor((now - Date.parse(iso)) / DAY_MS));
  return days === 1 ? 'hace 1 día' : `hace ${days} días`;
}

/**
 * "Reservado por Ana · enlace «Tía Ana» · hace 18 días". Missing parts are left out; with neither a name nor a
 * link label it reads "Reservado (sin datos) · hace 20 días".
 */
export function revealBadgeText(c: RevealedClaim, now: number = Date.now()): string {
  const parts: string[] = [];
  const link = c.linkLabel ? `enlace «${c.linkLabel}»${c.linkRevoked ? ' (revocado)' : ''}` : null;
  parts.push(c.name ? `Reservado por ${c.name}` : link ? 'Reservado' : 'Reservado (sin datos)');
  if (link) parts.push(link);
  parts.push(daysAgo(c.reservedAt, now));
  return parts.join(' · ');
}

export const byItem = (claims: RevealedClaim[]): Record<string, RevealedClaim> =>
  Object.fromEntries(claims.map((c) => [c.itemId, c]));
