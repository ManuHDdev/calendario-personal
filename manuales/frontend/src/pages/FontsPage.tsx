import { useEffect, useState } from 'react';
import AppHeader from '../components/AppHeader';
import { ensureFontStylesheet } from '../editor/fonts';
import { cssFamily } from '../editor/textStyle';
import { formatBytes } from '../lib/format';
import { deleteFont, listFonts, uploadFont } from '../services/api';
import type { FontInfo } from '../types';

const ACCEPT = '.ttf,.otf,.woff,.woff2';
const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];

/** "Lato-BoldItalic.woff2" -> { family: "Lato", weight: 700, style: "italic" }: a sensible first guess. */
export function guessFontMeta(fileName: string): { family: string; weight: number; style: 'normal' | 'italic' } {
  const base = fileName.replace(/\.[^.]+$/, '');
  const lower = base.toLowerCase();
  const style = /italic|oblique/.test(lower) ? 'italic' : 'normal';
  const weight = /thin|hairline/.test(lower)
    ? 100
    : /extralight|ultralight/.test(lower)
      ? 200
      : /light/.test(lower)
        ? 300
        : /medium/.test(lower)
          ? 500
          : /semibold|demibold/.test(lower)
            ? 600
            : /extrabold|ultrabold/.test(lower)
              ? 800
              : /black|heavy/.test(lower)
                ? 900
                : /bold/.test(lower)
                  ? 700
                  : 400;
  const family =
    base
      .replace(/[-_ ]?(thin|hairline|extralight|ultralight|light|regular|normal|book|medium|semibold|demibold|extrabold|ultrabold|bold|black|heavy|italic|oblique)+$/gi, '')
      .replace(/[^\p{L}\p{N} _-]+/gu, ' ')
      .trim() || base;
  return { family, weight, style };
}

export default function FontsPage() {
  const [fonts, setFonts] = useState<FontInfo[] | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [family, setFamily] = useState('');
  const [weight, setWeight] = useState(400);
  const [style, setStyle] = useState<'normal' | 'italic'>('normal');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = () =>
    listFonts()
      .then(setFonts)
      .catch((e) => setError(e instanceof Error ? e.message : 'Error al cargar'));

  useEffect(() => {
    ensureFontStylesheet();
    void reload();
  }, []);

  function pick(f: File | null) {
    setFile(f);
    setError(null);
    if (f) {
      const g = guessFontMeta(f.name);
      setFamily(g.family);
      setWeight(g.weight);
      setStyle(g.style);
    }
  }

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await uploadFont(file, { family: family.trim(), weight, style });
      setFile(null);
      setFamily('');
      (document.getElementById('font-file') as HTMLInputElement | null)?.form?.reset();
      ensureFontStylesheet(document, true);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir');
    } finally {
      setBusy(false);
    }
  }

  async function remove(f: FontInfo) {
    if (!window.confirm(`¿Eliminar la fuente "${f.family}" (${f.weight}${f.style === 'italic' ? ' cursiva' : ''})? Los textos que la usen pasarán a la fuente de reserva.`)) return;
    try {
      await deleteFont(f.id);
      ensureFontStylesheet(document, true);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar');
    }
  }

  return (
    <div className="page">
      <AppHeader title={<h1>Fuentes</h1>} backTo="/" />
      <main className="container">
        <form className="card font-form" onSubmit={upload}>
          <h2 className="section-title">Importar fuente</h2>
          <p className="muted small">.ttf, .otf, .woff o .woff2 (máx. 10 MB). Aparecerá en el selector de fuentes del editor y se verá igual en los enlaces públicos.</p>
          <input id="font-file" type="file" accept={ACCEPT} aria-label="Archivo de fuente" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
          <div className="row">
            <label className="field">
              <span>Nombre</span>
              <input className="input" value={family} maxLength={63} required onChange={(e) => setFamily(e.target.value)} />
            </label>
            <label className="field">
              <span>Grosor</span>
              <select className="input" value={weight} onChange={(e) => setWeight(Number(e.target.value))}>
                {WEIGHTS.map((w) => (
                  <option key={w} value={w}>{w}{w === 400 ? ' (normal)' : w === 700 ? ' (negrita)' : ''}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Estilo</span>
              <select className="input" value={style} onChange={(e) => setStyle(e.target.value as 'normal' | 'italic')}>
                <option value="normal">Normal</option>
                <option value="italic">Cursiva</option>
              </select>
            </label>
          </div>
          <button type="submit" className="btn btn--primary" disabled={!file || busy}>
            {busy ? 'Subiendo…' : 'Subir fuente'}
          </button>
          {error && <p className="error" role="alert">{error}</p>}
        </form>

        {fonts === null ? (
          <p className="muted">Cargando…</p>
        ) : fonts.length === 0 ? (
          <p className="empty">No has importado ninguna fuente.</p>
        ) : (
          <ul className="font-list">
            {fonts.map((f) => (
              <li key={f.id} className="font-item">
                <div>
                  <div className="font-sample" style={{ fontFamily: `${cssFamily(f.family)}, sans-serif`, fontWeight: f.weight, fontStyle: f.style }}>
                    {f.family} — El veloz murciélago hindú
                  </div>
                  <div className="muted small">
                    {f.weight} · {f.style === 'italic' ? 'cursiva' : 'normal'} · {f.format} · {formatBytes(f.size)}
                  </div>
                </div>
                <button type="button" className="icon-btn" aria-label={`Eliminar ${f.family}`} onClick={() => void remove(f)}>
                  🗑
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
