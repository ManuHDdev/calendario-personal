import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import { ensureFontStylesheet } from '../editor/fonts';
import ItemListView from '../items/ItemListView';
import { getChecks, getManual, imageSrc, setItemCheck } from '../services/api';
import type { ItemFlags, Manual } from '../types';

/**
 * Owner-side read view of a manual (light, good on mobile). For a checklist it loads the ticks and lets
 * writers tick items. A gift list renders its cards WITHOUT any reservation state: the owner must never see
 * what was reserved (the owner API does not even expose it).
 */
export function OwnerReadView({ manual, canWrite }: { manual: Manual; canWrite: boolean }) {
  const [checks, setChecks] = useState<ItemFlags>({});
  const [error, setError] = useState<string | null>(null);
  const isChecklist = manual.kind === 'checklist';

  useEffect(() => {
    if (!isChecklist) return;
    getChecks(manual.id)
      .then((r) => setChecks(r.checks))
      .catch(() => setError('No se pudo cargar el estado de las tareas'));
  }, [manual.id, isChecklist]);

  const toggle = useCallback(
    async (itemId: string, checked: boolean) => {
      setError(null);
      setChecks((c) => {
        const next = { ...c };
        if (checked) next[itemId] = true;
        else delete next[itemId];
        return next;
      });
      try {
        setChecks((await setItemCheck(manual.id, itemId, checked)).checks);
      } catch {
        setError('No se pudo guardar el cambio');
        getChecks(manual.id)
          .then((r) => setChecks(r.checks))
          .catch(() => undefined);
      }
    },
    [manual.id],
  );

  return (
    <main className="paper-wrap">
      {error && <p className="error banner" role="alert">{error}</p>}
      <article className="paper">
        <ItemListView
          content={manual.content}
          resolveImageSrc={imageSrc}
          kind={manual.kind}
          checklist={isChecklist ? { checks, canCheck: canWrite, onToggle: (id, c) => void toggle(id, c) } : undefined}
        />
      </article>
    </main>
  );
}

/** /m/:id/ver — the read view as its own page, linked from the editor. */
export default function ViewPage({ canWrite }: { canWrite: boolean }) {
  const { id = '' } = useParams();
  const [manual, setManual] = useState<Manual | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ensureFontStylesheet();
    getManual(id)
      .then(setManual)
      .catch((e) => setError(e instanceof Error ? e.message : 'No se pudo cargar'));
  }, [id]);

  return (
    <div className="page">
      <AppHeader
        title={<h1>{manual?.title || 'Manual'}</h1>}
        backTo="/"
        actions={
          canWrite && manual ? (
            <Link to={`/m/${manual.id}`} className="btn btn--ghost">
              Editar
            </Link>
          ) : undefined
        }
      />
      {error ? (
        <main className="container"><p className="error" role="alert">{error}</p></main>
      ) : !manual ? (
        <main className="container"><p className="muted">Cargando…</p></main>
      ) : (
        <OwnerReadView manual={manual} canWrite={canWrite} />
      )}
    </div>
  );
}
