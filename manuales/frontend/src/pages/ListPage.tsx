import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import { formatDate } from '../lib/format';
import { createManual, deleteManual, listManuals } from '../services/api';
import type { ManualSummary } from '../types';

export default function ListPage({ canWrite }: { canWrite: boolean }) {
  const [manuals, setManuals] = useState<ManualSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    listManuals()
      .then(setManuals)
      .catch((e) => setError(e instanceof Error ? e.message : 'Error al cargar'));
  }, []);

  async function create() {
    try {
      const m = await createManual('Sin título');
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
  const visible = manuals?.filter((m) => !q || m.title.toLowerCase().includes(q)) ?? [];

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
          {canWrite && (
            <button type="button" className="btn btn--primary" onClick={() => void create()}>
              + Nuevo manual
            </button>
          )}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {manuals === null && !error ? (
          <p className="muted">Cargando…</p>
        ) : visible.length === 0 ? (
          <p className="empty">{q ? 'Ningún manual coincide.' : 'Todavía no hay manuales.'}</p>
        ) : (
          <ul className="manual-list">
            {visible.map((m) => (
              <li key={m.id} className="manual-card">
                <Link to={`/m/${m.id}`} className="manual-card__link">
                  <span className="manual-card__title">{m.title || 'Sin título'}</span>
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
    </div>
  );
}
