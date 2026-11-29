import { useEffect, useRef, useState } from 'react';
import ReactCrop, { type PercentCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import {
  ASPECT_PRESETS,
  ZOOM_MAX,
  ZOOM_MIN,
  displaySize,
  initialCrop,
  isNoop,
  nextTurn,
  percentToPixels,
  rotatedSize,
  type OutputType,
  type QuarterTurns,
} from './cropMath';
import { renderCrop, rotatedPreviewUrl } from './renderCrop';

export interface CropSource {
  /** Object URL of a local file, or the (same-origin) URL of an uploaded image. */
  url: string;
  mime: string;
  name: string;
}

export type CropDecision =
  | { kind: 'cancel' }
  | { kind: 'original' }
  | { kind: 'crop'; blob: Blob; type: OutputType };

interface Props {
  source: CropSource;
  /** Re-cropping an image already in the manual (the source is its original). */
  recrop?: boolean;
  onDone: (decision: CropDecision) => void;
}

interface Loaded {
  img: HTMLImageElement;
  width: number;
  height: number;
}

const DEFAULT_BOX = { width: 640, height: 420 };
const pct = (r: { x: number; y: number; width: number; height: number }): PercentCrop => ({ unit: '%', ...r });

/**
 * Crop dialog shown before an image is uploaded (and by "Recortar" on an image already inserted).
 * Free-form or preset aspect, zoom (display only, for precision), 90° rotation. The crop is rendered on a
 * canvas from the full-resolution source; "Usar original" skips it entirely.
 */
export default function CropDialog({ source, recrop = false, onDone }: Props) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<QuarterTurns>(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [aspect, setAspect] = useState<number | undefined>(undefined);
  const [crop, setCrop] = useState<PercentCrop>(pct(initialCrop(undefined, 1, 1)));
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false);
  const [box, setBox] = useState(DEFAULT_BOX);
  const boxRef = useRef<HTMLDivElement>(null);
  const isGif = source.mime === 'image/gif';

  useEffect(() => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => setLoaded({ img, width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => setError('No se pudo cargar la imagen para recortarla.');
    img.src = source.url;
    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, [source.url]);

  useEffect(() => {
    const el = boxRef.current;
    if (el && el.clientWidth > 0) setBox({ width: el.clientWidth, height: Math.max(240, Math.min(window.innerHeight * 0.55, 520)) });
  }, []);

  // The preview is the image as rotated; the selection restarts on every rotation.
  useEffect(() => {
    if (!loaded) return;
    const r = rotatedSize(loaded.width, loaded.height, turns);
    setCrop(pct(initialCrop(aspect, r.width, r.height)));
    if (turns === 0) {
      setPreviewUrl(source.url);
      return;
    }
    let url: string | null = null;
    let cancelled = false;
    rotatedPreviewUrl(loaded.img, loaded, turns)
      .then((u) => {
        url = u;
        if (cancelled) URL.revokeObjectURL(u);
        else setPreviewUrl(u);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'No se pudo girar la imagen.'));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
    // aspect is applied by its own handler; re-running this on aspect change would re-render the preview.
  }, [loaded, turns, source.url]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onDone({ kind: 'cancel' });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onDone]);

  function chooseAspect(value: number | undefined) {
    setAspect(value);
    if (!loaded) return;
    const r = rotatedSize(loaded.width, loaded.height, turns);
    setCrop(pct(initialCrop(value, r.width, r.height)));
  }

  async function apply() {
    if (!loaded) return;
    const r = rotatedSize(loaded.width, loaded.height, turns);
    const pixels = percentToPixels(crop, r.width, r.height);
    if (isNoop(pixels, loaded.width, loaded.height, turns)) {
      onDone({ kind: 'original' });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const out = await renderCrop(loaded.img, loaded, turns, pixels, source.mime);
      onDone({ kind: 'crop', blob: out.blob, type: out.type });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo recortar la imagen.');
      setBusy(false);
    }
  }

  const rotated = loaded ? rotatedSize(loaded.width, loaded.height, turns) : null;
  const shown = rotated ? displaySize(rotated, box, zoom) : null;

  return (
    <div className="overlay" role="presentation">
      <section className="dialog dialog--wide" role="dialog" aria-modal="true" aria-labelledby="crop-title">
        <header className="dialog__header">
          <h2 id="crop-title">{recrop ? 'Recortar imagen' : 'Recortar antes de insertar'}</h2>
        </header>

        <div className="crop-controls">
          <div className="crop-aspects" role="group" aria-label="Proporción">
            {ASPECT_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className={`chip${aspect === p.value ? ' chip--active' : ''}`}
                aria-pressed={aspect === p.value}
                onClick={() => chooseAspect(p.value)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn--ghost" onClick={() => setTurns((t) => nextTurn(t))} disabled={!loaded || busy}>
            ⟳ Girar 90°
          </button>
          <label className="crop-zoom">
            Zoom
            <input
              type="range"
              aria-label="Zoom"
              min={ZOOM_MIN}
              max={ZOOM_MAX}
              step={0.1}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
            />
          </label>
        </div>

        {isGif && (
          <p className="muted crop-note">
            Los GIF se recortan como imagen fija (solo el primer fotograma). Para conservar la animación, usa «Usar original».
          </p>
        )}

        <div className="crop-box" ref={boxRef} style={{ height: box.height }}>
          {error ? (
            <p className="error" role="alert">{error}</p>
          ) : !loaded || !previewUrl || !shown ? (
            <p className="muted">Cargando imagen…</p>
          ) : (
            <ReactCrop
              crop={crop}
              aspect={aspect}
              keepSelection
              ruleOfThirds
              minWidth={8}
              minHeight={8}
              disabled={busy}
              onChange={(_px, percent) => setCrop(percent)}
            >
              <img src={previewUrl} alt="Imagen a recortar" style={{ width: shown.width, height: shown.height, maxWidth: 'none' }} />
            </ReactCrop>
          )}
        </div>

        <footer className="dialog__footer">
          <button type="button" className="btn btn--ghost" onClick={() => onDone({ kind: 'cancel' })} disabled={busy}>
            Cancelar
          </button>
          <button type="button" className="btn" onClick={() => onDone({ kind: 'original' })} disabled={busy}>
            Usar original
          </button>
          <button type="button" className="btn btn--primary" onClick={() => void apply()} disabled={!loaded || !previewUrl || busy}>
            {busy ? 'Recortando…' : 'Recortar'}
          </button>
        </footer>
      </section>
    </div>
  );
}
