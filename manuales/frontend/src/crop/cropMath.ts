/**
 * Pure geometry and format decisions for the client-side crop. The canvas work lives in renderCrop.ts; this
 * file has no DOM so it can be tested exhaustively.
 *
 * Coordinates: the crop rectangle is expressed against the image AFTER rotation (what the user sees in the
 * dialog), in percent of that rotated image, as react-image-crop reports it.
 */

export type QuarterTurns = 0 | 1 | 2 | 3;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AspectPreset {
  label: string;
  /** width / height; undefined = free-form. */
  value: number | undefined;
}

export const ASPECT_PRESETS: AspectPreset[] = [
  { label: 'Libre', value: undefined },
  { label: '1:1', value: 1 },
  { label: '4:3', value: 4 / 3 },
  { label: '16:9', value: 16 / 9 },
  { label: '3:4', value: 3 / 4 },
];

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 4;

export const nextTurn = (t: QuarterTurns): QuarterTurns => ((t + 1) % 4) as QuarterTurns;

/** Size of the image once rotated by `turns` quarter turns clockwise. */
export function rotatedSize(width: number, height: number, turns: QuarterTurns): { width: number; height: number } {
  return turns % 2 === 0 ? { width, height } : { width: height, height: width };
}

/**
 * Percent crop (0-100) -> integer pixel rectangle inside a `width` x `height` image. Rounds to whole pixels,
 * clamps to the image and never returns an empty rectangle (a zero-sized canvas cannot be encoded).
 */
export function percentToPixels(crop: Rect, width: number, height: number): Rect {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const x = clamp(Math.round((crop.x / 100) * width), 0, width - 1);
  const y = clamp(Math.round((crop.y / 100) * height), 0, height - 1);
  const right = clamp(Math.round(((crop.x + crop.width) / 100) * width), x + 1, width);
  const bottom = clamp(Math.round(((crop.y + crop.height) / 100) * height), y + 1, height);
  return { x, y, width: right - x, height: bottom - y };
}

/**
 * Starting selection for an aspect preset: the largest centred rectangle of that aspect inside a
 * `width` x `height` image, in percent. Free-form starts with the whole image selected.
 */
export function initialCrop(aspect: number | undefined, width: number, height: number): Rect {
  if (!aspect || width <= 0 || height <= 0) return { x: 0, y: 0, width: 100, height: 100 };
  let w = 100;
  let h = 100;
  if (width / height > aspect) w = ((height * aspect) / width) * 100;
  else h = (width / aspect / height) * 100;
  return { x: (100 - w) / 2, y: (100 - h) / 2, width: w, height: h };
}

/** True when the crop keeps the whole (unrotated) image, i.e. cropping would only re-encode it. */
export function isNoop(pixels: Rect, width: number, height: number, turns: QuarterTurns): boolean {
  return turns === 0 && pixels.x === 0 && pixels.y === 0 && pixels.width === width && pixels.height === height;
}

/** Any pixel not fully opaque? `data` is RGBA as returned by getImageData. */
export function hasTransparency(data: Uint8ClampedArray): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return true;
  return false;
}

export type OutputType = 'image/png' | 'image/jpeg' | 'image/webp';

/**
 * Output format of a crop:
 * - transparency (only possible for PNG/WebP/GIF sources) -> PNG, lossless, keeps the alpha channel;
 * - JPEG source -> JPEG (it was lossy already; re-encoding at high quality does not visibly degrade it);
 * - opaque PNG/WebP/GIF (screenshots, diagrams) -> WebP, which keeps text sharp at a fraction of PNG's size.
 *   Browsers that cannot encode WebP fall back to JPEG (see renderCrop.ts).
 */
export function chooseOutputType(sourceMime: string, transparent: boolean): OutputType {
  if (transparent) return 'image/png';
  if (sourceMime === 'image/jpeg') return 'image/jpeg';
  return 'image/webp';
}

export const OUTPUT_QUALITY = 0.92;

/** "foto.png" + image/webp -> "foto-recorte.webp". */
export function croppedFileName(original: string, type: OutputType): string {
  const base = original.replace(/\.[^.]+$/, '') || 'imagen';
  const ext = type === 'image/jpeg' ? 'jpg' : type === 'image/png' ? 'png' : 'webp';
  return `${base}-recorte.${ext}`;
}

/**
 * Display size of the image inside the dialog: fitted into the box at zoom 1, then multiplied by the zoom
 * (the box scrolls). The crop itself is in percent, so zoom never changes the result, only the precision.
 */
export function displaySize(
  natural: { width: number; height: number },
  box: { width: number; height: number },
  zoom: number,
): { width: number; height: number } {
  const fit = Math.min(box.width / natural.width, box.height / natural.height, 1);
  const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
  return { width: Math.round(natural.width * fit * z), height: Math.round(natural.height * fit * z) };
}
