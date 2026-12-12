import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import { ensureFontStylesheet } from '../editor/fonts';
import ItemListView from '../items/ItemListView';
import { TickTracker, withFlag } from '../items/tickSync';
import { byItem, type RevealedClaim } from '../items/claimReveal';
import { getChecks, getManual, getRevealedClaims, imageSrc, setItemCheck } from '../services/api';
import type { ItemFlags, Manual } from '../types';

/**
 * Owner-side read view of a manual (light, good on mobile). For a checklist it loads the ticks and lets
 * writers tick items. For a gift list, writers see only reservations at least 2 weeks old (who and through
 * which link); younger ones never reach the browser. Readers see no reservation state at all.
 */
export function OwnerReadView({ manual, canWrite }: { manual: Manual; canWrite: boolean }) {
  const [checks, setChecks] = useState<ItemFlags>({});
  const [error, setError] = useState<string | null>(null);
  const isChecklist = manual.kind === 'checklist';
  const showReveals = manual.kind === 'gift_list' && canWrite;
  const [revealed, setRevealed] = useState<Record<string, RevealedClaim>>({});
  const ticks = useRef(new TickTracker());

  useEffect(() => {
    if (!showReveals) return;
    getRevealedClaims(manual.id)
      .then((list) => setRevealed(byItem(list)))
      .catch(() => setError('No se pudieron cargar las reservas antiguas'));
  }, [manual.id, showReveals]);

  useEffect(() => {
    if (!isChecklist) return;
    getChecks(manual.id)
      .then((r) => setChecks(ticks.current.overlay(r.checks)))
      .catch(() => setError('No se pudo cargar el estado de las tareas'));
  }, [manual.id, isChecklist]);

  const toggle = useCallback(
    async (itemId: string, checked: boolean) => {
      setError(null);
      // Optimistic; each answer settles only its own item, and only if not ticked again since (TickTracker).
      const seq = ticks.current.begin(itemId, checked);
      setChecks((c) => withFlag(c, itemId, checked));
      try {
        const { checks: server } = await setItemCheck(manual.id, itemId, checked);
        if (ticks.current.finish(itemId, seq)) setChecks((c) => withFlag(c, itemId, server[itemId] === true));
      } catch {
        if (!ticks.current.finish(itemId, seq)) return;
        setError('No se pudo guardar el cambio');
        getChecks(manual.id)
          .then((r) => setChecks(ticks.current.overlay(r.checks)))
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
          revealed={showReveals ? revealed : undefined}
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
