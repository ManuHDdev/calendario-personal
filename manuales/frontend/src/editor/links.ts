/**
 * Link href allowlist, frontend copy of backend/src/domain/links.ts (the backend re-checks every save; this
 * copy keeps the editor from ever producing a link the server would refuse). Keep both in
 * sync (the same vectors are tested on both sides).
 *
 * Accepted: absolute http(s) URLs with a host, mailto: and tel:. Everything else is refused: other schemes
 * (javascript:, data:, vbscript:, file:, ...), scheme-relative (//host) and relative URLs, and any
 * whitespace, control or invisible character anywhere (browsers strip some of those before parsing the
 * scheme, which is how "java\tscript:" style obfuscation works).
 */
export const MAX_HREF_LENGTH = 2048;

/** rel/target every link is rendered with. */
export const LINK_REL = 'noopener noreferrer nofollow';
export const LINK_TARGET = '_blank';

/** Code point ranges (inclusive) that may never appear in an href. */
const FORBIDDEN_RANGES: [number, number][] = [
  [0x00, 0x20], // C0 controls and space
  [0x7f, 0xa0], // DEL, C1 controls, NBSP
  [0xad, 0xad], // soft hyphen
  [0x1680, 0x1680],
  [0x180e, 0x180e],
  [0x2000, 0x200f], // spaces, zero-width, LRM/RLM
  [0x2028, 0x202f], // line/paragraph separators, bidi embeddings, NNBSP
  [0x205f, 0x206f],
  [0x3000, 0x3000],
  [0xfeff, 0xfeff], // BOM / zero-width no-break space
];
const hasForbiddenChar = (s: string) =>
  s.includes(String.fromCharCode(92)) || // backslash: browsers read it as '/' in http(s) URLs
  [...s].some((ch) => {
    const cp = ch.codePointAt(0)!;
    return FORBIDDEN_RANGES.some(([lo, hi]) => cp >= lo && cp <= hi);
  });
const TEL_RE = /^tel:\+?[0-9][0-9().-]{0,31}$/i;
const MAILTO_RE = /^mailto:[^@\s<>"]+@[^@\s<>"]+$/i;
const HTTP_RE = /^https?:\/\/[^/?#]/i;

export function isAllowedHref(href: unknown): href is string {
  if (typeof href !== 'string' || href.length === 0 || href.length > MAX_HREF_LENGTH) return false;
  if (hasForbiddenChar(href)) return false;
  const lower = href.toLowerCase();
  if (lower.startsWith('tel:')) return TEL_RE.test(href);
  if (lower.startsWith('mailto:')) return MAILTO_RE.test(href.split('?')[0]);
  if (!HTTP_RE.test(href)) return false;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.length > 0;
}

const HAS_SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Adds the scheme TipTap's autolink/linkify leave out ("example.com", "ana@example.com"). Anything that
 * already has a scheme, or starts like a relative URL, is returned unchanged so the allowlist judges it.
 */
export function withDefaultProtocol(url: string): string {
  if (HAS_SCHEME_RE.test(url) || /^[/?#.]/.test(url)) return url;
  if (/^[^@/]+@[^@/]+$/.test(url)) return `mailto:${url}`;
  return `https://${url}`;
}

/** The href a raw value stands for, or null when it is not allowed. Used for autolink, paste and parsing. */
export function toSafeHref(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const href = withDefaultProtocol(raw);
  return isAllowedHref(href) ? href : null;
}

/**
 * What the user typed in the link box -> href, or null. Surrounding spaces are forgiven; a bare word with
 * no dot ("hola") is not taken for a host, it is almost always a typo.
 */
export function normalizeUserHref(input: string): string | null {
  const v = input.trim();
  if (!v) return null;
  if (!HAS_SCHEME_RE.test(v) && !v.includes('@') && !/^[^/?#]+[.][^/?#]/.test(v)) return null;
  return toSafeHref(v);
}
