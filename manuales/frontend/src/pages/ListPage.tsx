import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import { formatDate } from '../lib/format';
import { createManual, deleteManual, listManuals } from '../services/api';
import { KIND_LABEL, type ManualKind, type ManualSummary } from '../types';

const KIND_ICON: Record<ManualKind, string> = { manual: '📄', gift_list: '🎁', checklist: '☑' };
const KIND_HELP: Record<ManualKind, string> = {
  manual: 'Un documento normal.',
  gift_list: 'Cada regalo es una tarjeta; quien tenga el enlace puede reservarlo sin que tú veas cuál.',
  checklist: 'Cada tarea es una tarjeta que se puede tachar (tú y, si lo permites, quien tenga el enlace).',
};

export default function ListPage({ canWrite }: { canWrite: boolean }) {
  const [manuals, setManuals] = useState<ManualSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [kindFilter, setKindFilter] = useState<ManualKind | ''>('');
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    listManuals()
      .then(setManuals)
      .catch((e) => setError(e instanceof Error ? e.message : 'Error al cargar'));
  }, []);

  async function create(title: string, kind: ManualKind) {
    try {
      const m = await createManual(title.trim() || 'Sin título', kind);
      navigate(`/m/${m.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear');
    }
  }

  async function remove(m: ManualSummary) {
    if (!window.confirm(`¿Eliminar "${m.title || 'Sin título'}"? Se borran también sus imágenes y enlaces públicos. No se puede deshacer.`)) return;
    try {
      await deleteManual(m.id);
      setManuals((list) => list?.filter((x) => x.id !== m.id) ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo eliminar');
    }
  }

  const q = filter.trim().toLowerCase();
  const visible =
    manuals?.filter((m) => (!q || m.title.toLowerCase().includes(q)) && (!kindFilter || m.kind === kindFilter)) ?? [];

  return (
    <div className="page">
      <AppHeader
        title={<h1>Manuales</h1>}
        actions={
          canWrite ? (
            <Link to="/fuentes" className="btn btn--ghost">
              Fuentes
            </Link>
          ) : undefined
        }
      />
      <main className="container">
        <div className="row">
          <input
            className="input"
            type="search"
            placeholder="Buscar por título"
            aria-label="Buscar por título"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <select
            className="tb-select"
            aria-label="Filtrar por tipo"
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as ManualKind | '')}
          >
            <option value="">Todos los tipos</option>
            {(Object.keys(KIND_LABEL) as ManualKind[]).map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
          {canWrite && (
            <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
              + Nuevo
            </button>
          )}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {manuals === null && !error ? (
          <p className="muted">Cargando…</p>
        ) : visible.length === 0 ? (
          <p className="empty">{q || kindFilter ? 'Ningún manual coincide.' : 'Todavía no hay manuales.'}</p>
        ) : (
          <ul className="manual-list">
            {visible.map((m) => (
              <li key={m.id} className="manual-card">
                <Link to={`/m/${m.id}`} className="manual-card__link">
                  <span className="manual-card__title">
                    {m.title || 'Sin título'}{' '}
                    {m.kind !== 'manual' && (
                      <span className={`kind-badge kind-badge--${m.kind}`}>
                        {KIND_ICON[m.kind]} {KIND_LABEL[m.kind]}
                      </span>
                    )}
                  </span>
                  <span className="muted small">Editado {formatDate(m.updated_at)}</span>
                </Link>
                {canWrite && (
                  <button type="button" className="icon-btn" aria-label={`Eliminar ${m.title}`} onClick={() => void remove(m)}>
                    🗑
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </main>
      {creating && <NewManualDialog onCancel={() => setCreating(false)} onCreate={(t, k) => void create(t, k)} />}
    </div>
  );
}

export function NewManualDialog({ onCancel, onCreate }: { onCancel: () => void; onCreate: (title: string, kind: ManualKind) => void }) {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<ManualKind>('manual');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);
  return (
    <div className="overlay" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-title"
        onSubmit={(e) => {
          e.preventDefault();
          onCreate(title, kind);
        }}
      >
        <header className="dialog__header">
          <h2 id="new-title">Nuevo</h2>
        </header>
        <input
          className="input"
          aria-label="Título"
          placeholder="Título (opcional)"
          maxLength={200}
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <fieldset className="kind-choice">
          <legend>Tipo</legend>
          {(Object.keys(KIND_LABEL) as ManualKind[]).map((k) => (
            <label key={k} className="kind-choice__option">
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
              <span>
                <strong>
                  {KIND_ICON[k]} {KIND_LABEL[k]}
                </strong>
                <span className="muted small"> — {KIND_HELP[k]}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <footer className="dialog__footer">
          <button type="button" className="btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary">
            Crear
          </button>
        </footer>
      </form>
    </div>
  );
}
