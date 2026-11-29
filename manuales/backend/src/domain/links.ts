/**
 * Link href allowlist. Hrefs end up in <a href> on the public, unauthenticated viewer, so this is the line
 * between "a manual with links" and "a stored XSS". Mirrored in frontend/src/editor/links.ts: keep both in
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
