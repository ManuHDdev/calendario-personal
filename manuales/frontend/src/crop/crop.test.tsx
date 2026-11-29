import { Editor as CoreEditor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildExtensions } from '../editor/extensions';
import { replaceImageId, selectedImage } from '../editor/imageNodes';
import CropDialog from './CropDialog';
import {
  chooseOutputType,
  croppedFileName,
  displaySize,
  hasTransparency,
  initialCrop,
  isNoop,
  nextTurn,
  percentToPixels,
  rotatedSize,
} from './cropMath';
import { renderCrop, rotatedPreviewUrl, type CanvasLike } from './renderCrop';

describe('crop math', () => {
  it('swaps width and height on odd quarter turns', () => {
    expect(rotatedSize(400, 300, 0)).toEqual({ width: 400, height: 300 });
    expect(rotatedSize(400, 300, 1)).toEqual({ width: 300, height: 400 });
    expect(rotatedSize(400, 300, 2)).toEqual({ width: 400, height: 300 });
    expect(rotatedSize(400, 300, 3)).toEqual({ width: 300, height: 400 });
    expect([0, 1, 2, 3].map((t) => nextTurn(t as 0))).toEqual([1, 2, 3, 0]);
  });

  it('converts a percent crop to whole, clamped, never-empty pixels', () => {
    expect(percentToPixels({ x: 10, y: 20, width: 50, height: 25 }, 1000, 800)).toEqual({ x: 100, y: 160, width: 500, height: 200 });
    expect(percentToPixels({ x: 33.333, y: 0, width: 33.333, height: 100 }, 100, 100)).toEqual({ x: 33, y: 0, width: 34, height: 100 });
    // Overflow past the image is clamped; a zero-sized selection becomes 1px.
    expect(percentToPixels({ x: 90, y: 90, width: 50, height: 50 }, 100, 100)).toEqual({ x: 90, y: 90, width: 10, height: 10 });
    expect(percentToPixels({ x: 100, y: 100, width: 0, height: 0 }, 100, 100)).toEqual({ x: 99, y: 99, width: 1, height: 1 });
  });

  it('starts free-form with the whole image and presets with the largest centred rectangle', () => {
    expect(initialCrop(undefined, 800, 600)).toEqual({ x: 0, y: 0, width: 100, height: 100 });
    const sq = initialCrop(1, 800, 600);
    expect(sq.height).toBe(100);
    expect(sq.width).toBeCloseTo(75);
    expect(sq.x).toBeCloseTo(12.5);
    const wide = initialCrop(16 / 9, 1000, 1000);
    expect(wide.width).toBe(100);
    expect(wide.height).toBeCloseTo(56.25);
    expect(wide.y).toBeCloseTo(21.875);
    // The resulting pixel rectangle has the requested aspect.
    const px = percentToPixels(initialCrop(4 / 3, 1200, 1200), 1200, 1200);
    expect(px.width / px.height).toBeCloseTo(4 / 3, 2);
    const tall = percentToPixels(initialCrop(3 / 4, 1600, 900), 1600, 900);
    expect(tall.width / tall.height).toBeCloseTo(3 / 4, 2);
  });

  it('detects a crop that changes nothing', () => {
    expect(isNoop({ x: 0, y: 0, width: 50, height: 40 }, 50, 40, 0)).toBe(true);
    expect(isNoop({ x: 0, y: 0, width: 40, height: 50 }, 50, 40, 1)).toBe(false);
    expect(isNoop({ x: 1, y: 0, width: 49, height: 40 }, 50, 40, 0)).toBe(false);
  });

  it('picks the output format: PNG for transparency, JPEG for JPEG, WebP otherwise', () => {
    expect(hasTransparency(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 255]))).toBe(false);
    expect(hasTransparency(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 254]))).toBe(true);
    expect(chooseOutputType('image/png', true)).toBe('image/png');
    expect(chooseOutputType('image/png', false)).toBe('image/webp');
    expect(chooseOutputType('image/jpeg', false)).toBe('image/jpeg');
    expect(chooseOutputType('image/gif', false)).toBe('image/webp');
    expect(croppedFileName('foto.de.mar.png', 'image/webp')).toBe('foto.de.mar-recorte.webp');
    expect(croppedFileName('x.jpeg', 'image/jpeg')).toBe('x-recorte.jpg');
    expect(croppedFileName('', 'image/png')).toBe('imagen-recorte.png');
  });

  it('fits the image in the box at zoom 1 and scales it with the zoom', () => {
    expect(displaySize({ width: 2000, height: 1000 }, { width: 500, height: 500 }, 1)).toEqual({ width: 500, height: 250 });
    expect(displaySize({ width: 2000, height: 1000 }, { width: 500, height: 500 }, 2)).toEqual({ width: 1000, height: 500 });
    // Small images are not enlarged at zoom 1; zoom is clamped.
    expect(displaySize({ width: 100, height: 50 }, { width: 500, height: 500 }, 1)).toEqual({ width: 100, height: 50 });
    expect(displaySize({ width: 100, height: 50 }, { width: 500, height: 500 }, 99)).toEqual({ width: 400, height: 200 });
  });
});

/** A canvas double that records the 2D calls and encodes to a Blob of the requested (or forced) type. */
function fakeCanvas(opts: { alpha?: number; encodes?: string[] } = {}) {
  const calls: [string, ...unknown[]][] = [];
  const blobs: { type?: string; quality?: number }[] = [];
  const ctx = {
    translate: (...a: unknown[]) => calls.push(['translate', ...a]),
    rotate: (...a: unknown[]) => calls.push(['rotate', ...a]),
    scale: (...a: unknown[]) => calls.push(['scale', ...a]),
    drawImage: (...a: unknown[]) => calls.push(['drawImage', ...a]),
    getImageData: (_x: number, _y: number, w: number, h: number) => {
      calls.push(['getImageData', w, h]);
      const data = new Uint8ClampedArray(w * h * 4).fill(255);
      if (opts.alpha !== undefined) data[3] = opts.alpha;
      return { data };
    },
  };
  const canvas: CanvasLike & { calls: typeof calls; blobs: typeof blobs } = {
    width: 0,
    height: 0,
    calls,
    blobs,
    getContext: () => ctx as unknown as CanvasRenderingContext2D,
    toBlob: (cb, type, quality) => {
      blobs.push({ type, quality });
      const out = opts.encodes && type && !opts.encodes.includes(type) ? 'image/png' : type;
      cb(new Blob(['x'], { type: out }));
    },
  };
  return canvas;
}

const SOURCE = {} as CanvasImageSource;

describe('renderCrop (canvas mocked)', () => {
  it('sizes the canvas to the crop and draws the source shifted by the crop origin', async () => {
    const c = fakeCanvas();
    const out = await renderCrop(SOURCE, { width: 400, height: 300 }, 0, { x: 50, y: 20, width: 100, height: 80 }, 'image/jpeg', () => c);
    expect([c.width, c.height]).toEqual([100, 80]);
    expect(c.calls).toEqual([
      ['translate', -50, -20],
      ['translate', 200, 150],
      ['rotate', 0],
      ['drawImage', SOURCE, -200, -150],
    ]);
    // JPEG sources cannot have alpha: no pixel readback, JPEG at high quality.
    expect(out.type).toBe('image/jpeg');
    expect(c.blobs).toEqual([{ type: 'image/jpeg', quality: 0.92 }]);
  });

  it('rotates around the centre of the rotated image for a quarter turn', async () => {
    const c = fakeCanvas();
    await renderCrop(SOURCE, { width: 400, height: 300 }, 1, { x: 0, y: 0, width: 300, height: 400 }, 'image/jpeg', () => c);
    expect(c.calls).toEqual([
      ['translate', -0, -0],
      ['translate', 150, 200],
      ['rotate', Math.PI / 2],
      ['drawImage', SOURCE, -200, -150],
    ]);
  });

  it('keeps PNG when the crop has transparency, WebP when it is opaque, JPEG if WebP cannot be encoded', async () => {
    const transparent = fakeCanvas({ alpha: 0 });
    expect((await renderCrop(SOURCE, { width: 10, height: 10 }, 0, { x: 0, y: 0, width: 5, height: 5 }, 'image/png', () => transparent)).type).toBe('image/png');
    expect(transparent.blobs).toEqual([{ type: 'image/png', quality: undefined }]);

    const opaque = fakeCanvas();
    const webp = await renderCrop(SOURCE, { width: 10, height: 10 }, 0, { x: 0, y: 0, width: 5, height: 5 }, 'image/png', () => opaque);
    expect(webp.type).toBe('image/webp');
    expect(webp.blob.type).toBe('image/webp');

    const noWebp = fakeCanvas({ encodes: ['image/png', 'image/jpeg'] });
    const fallback = await renderCrop(SOURCE, { width: 10, height: 10 }, 0, { x: 0, y: 0, width: 5, height: 5 }, 'image/gif', () => noWebp);
    expect(fallback.type).toBe('image/jpeg');
    expect(fallback.blob.type).toBe('image/jpeg');
  });

  it('downscales the rotated preview of big images', async () => {
    const c = fakeCanvas();
    const original = URL.createObjectURL;
    URL.createObjectURL = () => 'blob:preview';
    expect(await rotatedPreviewUrl(SOURCE, { width: 8000, height: 4000 }, 1, () => c)).toBe('blob:preview');
    expect([c.width, c.height]).toEqual([1024, 2048]);
    expect(c.calls[0]).toEqual(['scale', 0.256, 0.256]);
    URL.createObjectURL = original;
  });
});

describe('CropDialog', () => {
  const RealImage = window.Image;
  beforeEach(() => {
    // jsdom never loads images: this stand-in "loads" as 400x300 as soon as it gets a src.
    class LoadingImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      decoding = '';
      naturalWidth = 400;
      naturalHeight = 300;
      set src(_v: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
    window.Image = LoadingImage as unknown as typeof Image;
  });
  afterEach(() => {
    window.Image = RealImage;
  });

  const source = { url: 'blob:local', mime: 'image/png', name: 'foto.png' };

  it('offers the aspect presets, rotation and zoom', async () => {
    render(<CropDialog source={source} onDone={() => undefined} />);
    for (const label of ['Libre', '1:1', '4:3', '16:9', '3:4']) expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Libre' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '16:9' }));
    expect(screen.getByRole('button', { name: '16:9' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Zoom')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByAltText('Imagen a recortar')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Girar 90/ })).toBeEnabled();
  });

  it('"Usar original", "Cancelar" and Escape report their decision', async () => {
    const onDone = vi.fn();
    render(<CropDialog source={source} onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: 'Usar original' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onDone.mock.calls.map((c) => c[0])).toEqual([{ kind: 'original' }, { kind: 'cancel' }, { kind: 'cancel' }]);
  });

  it('cropping the untouched whole image just keeps the original (no re-encode)', async () => {
    const onDone = vi.fn();
    render(<CropDialog source={source} onDone={onDone} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Recortar' })).toBeEnabled());
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Recortar' }));
    });
    expect(onDone).toHaveBeenCalledWith({ kind: 'original' });
  });

  it('warns that GIFs are cropped to their first frame', () => {
    render(<CropDialog source={{ ...source, mime: 'image/gif' }} onDone={() => undefined} />);
    expect(screen.getByText(/primer fotograma/)).toBeInTheDocument();
  });
});

describe('re-crop swaps the image node', () => {
  const A = '11111111-1111-4111-8111-111111111111';
  const B = '22222222-2222-4222-8222-222222222222';
  const C = '33333333-3333-4333-8333-333333333333';

  function editorWith(ids: string[]) {
    return new CoreEditor({
      extensions: buildExtensions({ resolveImageSrc: (id) => `/img/${id}`, editable: true }),
      content: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }, ...ids.map((imageId) => ({ type: 'image', attrs: { imageId, width: 300, height: 200 } }))],
      },
    });
  }
  const images = (e: CoreEditor) => (e.getJSON().content ?? []).filter((n) => n.type === 'image').map((n) => n.attrs);

  it('reads the selected image and replaces its id, keeping the width but not the old height', () => {
    const e = editorWith([A, B]);
    let posB = -1;
    e.state.doc.descendants((n, p) => {
      if (n.attrs.imageId === B) posB = p;
    });
    e.view.dispatch(e.state.tr.setSelection(NodeSelection.create(e.state.doc, posB)));
    expect(selectedImage(e)).toMatchObject({ imageId: B, pos: posB });
    expect(replaceImageId(e, B, C, posB)).toBe(true);
    expect(images(e).map((a) => a?.imageId)).toEqual([A, C]);
    expect(images(e)[1]).toMatchObject({ width: 300, height: null });
    e.destroy();
  });

  it('finds the node by id when the hinted position moved, and fails if it is gone', () => {
    const e = editorWith([A]);
    expect(replaceImageId(e, A, B, 0)).toBe(true);
    expect(images(e).map((a) => a?.imageId)).toEqual([B]);
    expect(replaceImageId(e, A, C)).toBe(false);
    expect(selectedImage(e)).toBeNull();
    e.destroy();
  });
});
