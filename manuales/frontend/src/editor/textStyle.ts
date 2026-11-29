import { Color, FontFamily, FontSize } from '@tiptap/extension-text-style';

/*
 * Font size, family and colour are inline styles on the `textStyle` mark. TipTap's own extensions are used
 * for the commands (setFontSize, setFontFamily, setColor), but their attribute parse/render is replaced with
 * strict allowlists: stored content is also rendered on the public page, so only values that cannot smuggle
 * extra CSS (`;`, `:`, `(`, `url(...)`, ...) ever reach a style attribute.
 */

export const MIN_FONT_SIZE = 1;
export const MAX_FONT_SIZE = 400;
export const DEFAULT_FONT_SIZE_PT = 12;
export const FONT_SIZE_PRESETS = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72];

const SIZE_RE = /^(\d{1,3}(?:\.\d{1,2})?)(pt|px)$/;

/**
 * Parses what the user types in the size box: "12", "12pt", "16px", "10,5" -> normalized "12pt" / "16px" /
 * "10.5pt". The default unit is pt (as in Word). Returns null for anything that is not a sane size.
 */
export function parseFontSize(input: string | number | null | undefined): string | null {
  if (input == null) return null;
  const raw = String(input).trim().toLowerCase().replace(',', '.').replace(/\s+/g, '');
  const m = /^(\d+(?:\.\d+)?)(pt|px)?$/.exec(raw);
  if (!m) return null;
  const n = Math.round(Number(m[1]) * 100) / 100;
  if (!Number.isFinite(n) || n < MIN_FONT_SIZE || n > MAX_FONT_SIZE) return null;
  return `${n}${m[2] ?? 'pt'}`;
}

/** Numeric value shown in the size box for a stored size ("18pt" -> 18, "16px" -> 12 pt). */
export function fontSizeToPt(size: string | null | undefined): number | null {
  const m = size ? SIZE_RE.exec(size) : null;
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === 'pt' ? n : Math.round(n * 0.75 * 100) / 100;
}

/** Steps to the next/previous preset (Word's grow/shrink font buttons). */
export function stepFontSize(currentPt: number, direction: 1 | -1): number {
  if (direction > 0) return FONT_SIZE_PRESETS.find((p) => p > currentPt) ?? Math.min(MAX_FONT_SIZE, currentPt + 12);
  const smaller = [...FONT_SIZE_PRESETS].reverse().find((p) => p < currentPt);
  return smaller ?? Math.max(MIN_FONT_SIZE, currentPt - 1);
}

export const safeFontSize = (v: unknown): string | null => (typeof v === 'string' && SIZE_RE.test(v) ? v : null);

// Family stacks such as `Georgia, serif` or `"Mi Fuente", sans-serif`. No ; : ( ) { } \ < >.
const FAMILY_RE = /^[\p{L}\p{N} ,'"_-]{1,200}$/u;
export const safeFontFamily = (v: unknown): string | null =>
  typeof v === 'string' && FAMILY_RE.test(v.trim()) ? v.trim() : null;

const COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
export const safeColor = (v: unknown): string | null => (typeof v === 'string' && COLOR_RE.test(v) ? v : null);

// An unquoted family must be a valid CSS identifier: it cannot start with a digit (`2Peas`) or with a
// hyphen followed by a digit, and it must not be a generic family or CSS-wide keyword, which would change
// its meaning (an uploaded font called "serif" must not turn into the generic serif).
const PLAIN_IDENT_RE = /^(?:[A-Za-z_]|-[A-Za-z_])[\w-]*$/;
const RESERVED = new Set([
  'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif',
  'ui-monospace', 'ui-rounded', 'math', 'emoji', 'fangsong', 'inherit', 'initial', 'unset', 'revert',
  'revert-layer', 'default',
]);

/** Quotes a family name for CSS unless it is a plain identifier ("Mi Fuente", "2Peas" get quoted). */
export const cssFamily = (family: string) =>
  PLAIN_IDENT_RE.test(family) && !RESERVED.has(family.toLowerCase()) ? family : `"${family}"`;

function styleAttr(name: string, cssProp: string, sanitize: (v: unknown) => string | null) {
  return {
    [name]: {
      default: null,
      parseHTML: (el: HTMLElement) => sanitize(el.style.getPropertyValue(cssProp)),
      renderHTML: (attrs: Record<string, unknown>) => {
        const v = sanitize(attrs[name]);
        return v ? { style: `${cssProp}: ${v}` } : {};
      },
    },
  };
}

export const SafeFontSize = FontSize.extend({
  addGlobalAttributes() {
    return [{ types: ['textStyle'], attributes: styleAttr('fontSize', 'font-size', safeFontSize) }];
  },
});

export const SafeFontFamily = FontFamily.extend({
  addGlobalAttributes() {
    return [{ types: ['textStyle'], attributes: styleAttr('fontFamily', 'font-family', safeFontFamily) }];
  },
});

export const SafeColor = Color.extend({
  addGlobalAttributes() {
    return [{ types: ['textStyle'], attributes: styleAttr('color', 'color', safeColor) }];
  },
});
