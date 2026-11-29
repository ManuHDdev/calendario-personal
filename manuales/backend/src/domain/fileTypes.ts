import { HttpError } from '../errors';
import type { FontFormat, FontStyle } from './types';

export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const FONT_MAX_BYTES = 10 * 1024 * 1024;
/** Multipart file limit: the larger of both, +1 so "exactly at the limit" is accepted. */
export const UPLOAD_MAX_BYTES = Math.max(IMAGE_MAX_BYTES, FONT_MAX_BYTES);

export interface ImageType {
  mime: string;
  ext: string;
}

const startsWith = (buf: Buffer, bytes: number[], offset = 0) =>
  buf.length >= offset + bytes.length && bytes.every((b, i) => buf[offset + i] === b);
const ascii = (buf: Buffer, s: string, offset = 0) => startsWith(buf, [...Buffer.from(s, 'latin1')], offset);

/**
 * Detects the image type from its magic bytes. The declared MIME and the file name are never trusted.
 * SVG is deliberately not accepted: it can carry script.
 */
export function detectImage(buf: Buffer): ImageType | null {
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return { mime: 'image/jpeg', ext: 'jpg' };
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: 'image/png', ext: 'png' };
  if (ascii(buf, 'GIF87a') || ascii(buf, 'GIF89a')) return { mime: 'image/gif', ext: 'gif' };
  if (ascii(buf, 'RIFF') && ascii(buf, 'WEBP', 8)) return { mime: 'image/webp', ext: 'webp' };
  return null;
}

export function assertImage(buf: Buffer): ImageType {
  if (buf.length === 0) throw new HttpError(400, 'EmptyFile', 'The file is empty');
  if (buf.length > IMAGE_MAX_BYTES) throw new HttpError(413, 'PayloadTooLarge', 'Image exceeds 10 MB');
  const t = detectImage(buf);
  if (!t) throw new HttpError(415, 'UnsupportedImage', 'Only JPEG, PNG, GIF and WebP images are accepted');
  return t;
}

export const FONT_EXT: Record<FontFormat, string> = { truetype: 'ttf', opentype: 'otf', woff: 'woff', woff2: 'woff2' };
export const FONT_MIME: Record<FontFormat, string> = {
  truetype: 'font/ttf',
  opentype: 'font/otf',
  woff: 'font/woff',
  woff2: 'font/woff2',
};

/** Font container from the magic bytes (sfnt version / WOFF signature). */
export function detectFont(buf: Buffer): FontFormat | null {
  if (startsWith(buf, [0x00, 0x01, 0x00, 0x00]) || ascii(buf, 'true')) return 'truetype';
  if (ascii(buf, 'OTTO')) return 'opentype';
  if (ascii(buf, 'wOFF')) return 'woff';
  if (ascii(buf, 'wOF2')) return 'woff2';
  return null;
}

/** Which detected formats each accepted extension may carry (.otf files are sometimes TrueType-flavoured). */
const EXT_ACCEPTS: Record<string, FontFormat[]> = {
  ttf: ['truetype'],
  otf: ['opentype', 'truetype'],
  woff: ['woff'],
  woff2: ['woff2'],
};

export function assertFont(buf: Buffer, originalName: string): FontFormat {
  const ext = /\.([a-z0-9]+)$/i.exec(originalName)?.[1]?.toLowerCase() ?? '';
  const accepts = EXT_ACCEPTS[ext];
  if (!accepts) throw new HttpError(415, 'UnsupportedFont', 'Only .ttf, .otf, .woff and .woff2 files are accepted');
  if (buf.length === 0) throw new HttpError(400, 'EmptyFile', 'The file is empty');
  if (buf.length > FONT_MAX_BYTES) throw new HttpError(413, 'PayloadTooLarge', 'Font exceeds 10 MB');
  const format = detectFont(buf);
  if (!format || !accepts.includes(format)) {
    throw new HttpError(415, 'UnsupportedFont', `The file content is not a valid .${ext} font`);
  }
  return format;
}

// Letters (any script), digits, space, hyphen, underscore. The family name ends up inside a CSS string in
// fonts.css and in inline styles, so quotes, backslashes, semicolons and braces must never get through.
const FAMILY_RE = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,62}$/u;

export function parseFamily(raw: unknown, fallbackFileName: string): string {
  let v = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (!v) v = fallbackFileName.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} _-]+/gu, ' ').trim().replace(/\s+/g, ' ');
  if (!FAMILY_RE.test(v)) {
    throw new HttpError(400, 'InvalidFamily', 'Font name: 1-63 letters, digits, spaces, "-" or "_"');
  }
  return v;
}

export function parseWeight(raw: unknown): number {
  if (raw === undefined || raw === '') return 400;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 100 || n > 900 || n % 100 !== 0) {
    throw new HttpError(400, 'InvalidWeight', 'Weight must be 100, 200, ..., 900');
  }
  return n;
}

export function parseStyle(raw: unknown): FontStyle {
  if (raw === undefined || raw === '' || raw === 'normal') return 'normal';
  if (raw === 'italic') return 'italic';
  throw new HttpError(400, 'InvalidStyle', 'Style must be normal or italic');
}
