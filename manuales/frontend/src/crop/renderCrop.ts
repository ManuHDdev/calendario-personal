import {
  OUTPUT_QUALITY,
  chooseOutputType,
  hasTransparency,
  rotatedSize,
  type OutputType,
  type QuarterTurns,
  type Rect,
} from './cropMath';

/** The subset of a canvas this module uses, so tests can pass a fake (jsdom has no canvas). */
export interface CanvasLike {
  width: number;
  height: number;
  getContext(type: '2d'): CanvasRenderingContext2D | null;
  toBlob(cb: (blob: Blob | null) => void, type?: string, quality?: number): void;
}

export type CanvasFactory = () => CanvasLike;
export const PREVIEW_MAX_SIDE = 2048;
const defaultCanvas: CanvasFactory = () => document.createElement('canvas');

/**
 * Draws `source` rotated by `turns` quarter turns into `ctx`, shifted so that the `offset` point of the
 * rotated image lands at the canvas origin. One transform for both the preview and the crop.
 */
function drawRotated(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  natural: { width: number; height: number },
  turns: QuarterTurns,
  offset: { x: number; y: number },
): void {
  const r = rotatedSize(natural.width, natural.height, turns);
  ctx.translate(-offset.x, -offset.y);
  ctx.translate(r.width / 2, r.height / 2);
  ctx.rotate((turns * Math.PI) / 2);
  ctx.drawImage(source, -natural.width / 2, -natural.height / 2);
}

const toBlob = (canvas: CanvasLike, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo generar la imagen'))), type, quality),
  );

export interface CropResult {
  blob: Blob;
  type: OutputType;
}

/**
 * Crops (and rotates) `source` on a canvas and encodes it. `pixels` is in the coordinates of the ROTATED
 * image. Transparency is only checked when the source format can carry it (a JPEG never has alpha).
 */
export async function renderCrop(
  source: CanvasImageSource,
  natural: { width: number; height: number },
  turns: QuarterTurns,
  pixels: Rect,
  sourceMime: string,
  createCanvas: CanvasFactory = defaultCanvas,
): Promise<CropResult> {
  const canvas = createCanvas();
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('El navegador no permite recortar imágenes');
  drawRotated(ctx, source, natural, turns, pixels);

  const transparent =
    sourceMime !== 'image/jpeg' && hasTransparency(ctx.getImageData(0, 0, pixels.width, pixels.height).data);
  let type = chooseOutputType(sourceMime, transparent);
  let blob = await toBlob(canvas, type, type === 'image/png' ? undefined : OUTPUT_QUALITY);
  // A browser without a WebP encoder silently returns PNG: use JPEG instead (the image is opaque).
  if (type === 'image/webp' && blob.type !== 'image/webp') {
    type = 'image/jpeg';
    blob = await toBlob(canvas, type, OUTPUT_QUALITY);
  }
  return { blob, type };
}

/** The whole image rotated by `turns`, as a blob URL, so the crop UI can show (and crop) the rotated image. */
export async function rotatedPreviewUrl(
  source: CanvasImageSource,
  natural: { width: number; height: number },
  turns: QuarterTurns,
  createCanvas: CanvasFactory = defaultCanvas,
): Promise<string> {
  const r = rotatedSize(natural.width, natural.height, turns);
  // Only a preview: the crop is in percent and is later applied to the full-resolution source.
  const scale = Math.min(1, PREVIEW_MAX_SIDE / Math.max(r.width, r.height));
  const canvas = createCanvas();
  canvas.width = Math.max(1, Math.round(r.width * scale));
  canvas.height = Math.max(1, Math.round(r.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('El navegador no permite girar imágenes');
  ctx.scale(scale, scale);
  drawRotated(ctx, source, natural, turns, { x: 0, y: 0 });
  return URL.createObjectURL(await toBlob(canvas, 'image/png'));
}
