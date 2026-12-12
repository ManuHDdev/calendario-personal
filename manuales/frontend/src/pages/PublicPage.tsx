import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ThemeToggle from '../components/ThemeToggle';
import { ensureFontStylesheet } from '../editor/fonts';
import { forgetSecret, loadSecrets, pruneSecrets, storeSecret } from '../items/claimSecrets';
import { saveClaimerName } from '../items/claimReveal';
import ItemListView from '../items/ItemListView';
import ReserveDialog from '../items/ReserveDialog';
import { contentItemTitle } from '../items/itemTitle';
import { TickTracker, withFlag } from '../items/tickSync';
import { formatDate } from '../lib/format';
import {
  claimItem,
  getSharedManual,
  getSharedState,
  publicImageSrc,
  PublicApiError,
  releaseItem,
  setSharedCheck,
} from '../services/publicApi';
import type { SharedItemState, SharedManual } from '../types';

/** How often reservations/ticks are refreshed while the page is open (also on window focus). */
export const POLL_MS = 30_000;

export const TOO_MANY_CHANGES = 'Demasiados cambios seguidos, espera un momento';
const isRateLimited = (e: unknown) => e instanceof PublicApiError && e.status === 429;

/**
 * Read-only page for someone holding a share link (/manuales/p/<token>). No Keycloak, no launcher: this
 * module tree never imports services/keycloak. Gift lists can be reserved and checklists ticked (when the
 * link allows it) from here.
 */
export default function PublicPage({ token }: { token: string | null }) {
  const [manual, setManual] = useState<SharedManual | null>(null);
  const [state, setState] = useState<SharedItemState | null>(null);
  const [error, setError] = useState<'gone' | 'other' | null>(token ? null : 'gone');
  const [secrets, setSecrets] = useState<Record<string, string>>(() => (token ? loadSecrets(token) : {}));
  const [busy, setBusy] = useState<string | null>(null);
  /** Item whose reserve dialog is open. */
  const [reserving, setReserving] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const ticks = useRef(new TickTracker());

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 5000);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const applyState = useCallback(
    (s: SharedItemState) => {
      setState(s.checks ? { ...s, checks: ticks.current.overlay(s.checks) } : s);
      if (token && s.kind === 'gift_list') setSecrets(pruneSecrets(token, s.claims ?? {}));
    },
    [token],
  );

  useEffect(() => {
    if (!token) return;
    ensureFontStylesheet();
    getSharedManual(token)
      .then((m) => {
        setManual(m);
        applyState(m);
        document.title = m.title || 'Manual';
      })
      .catch((e) => setError(e instanceof PublicApiError && e.status === 404 ? 'gone' : 'other'));
  }, [token, applyState]);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      applyState(await getSharedState(token));
    } catch (e) {
      if (e instanceof PublicApiError && e.status === 404) setError('gone');
    }
  }, [token, applyState]);

  // Poll only for lists whose state can change under us.
  const kind = manual?.kind;
  useEffect(() => {
    if (kind !== 'gift_list' && kind !== 'checklist') return;
    const id = window.setInterval(() => void refresh(), POLL_MS);
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
  }, [kind, refresh]);

  const resolve = useCallback((imageId: string) => publicImageSrc(token ?? '', imageId), [token]);

  async function reserve(itemId: string, name: string | null) {
    if (!token) return;
    setReserving(null);
    saveClaimerName(name);
    setBusy(itemId);
    try {
      const secret = await claimItem(token, itemId, name);
      setSecrets(storeSecret(token, itemId, secret));
      notify('Reservado. Puedes anularlo desde cualquier dispositivo con este mismo enlace.');
    } catch (e) {
      notify(
        e instanceof PublicApiError && e.status === 409
          ? 'Alguien se te ha adelantado: ya estaba reservado.'
          : isRateLimited(e)
            ? TOO_MANY_CHANGES
            : 'No se pudo reservar. Inténtalo de nuevo.',
      );
    } finally {
      setBusy(null);
      await refresh();
    }
  }

  async function release(itemId: string) {
    // With this browser's secret if it has one; otherwise the claim was made through this same link.
    const secret = secrets[itemId];
    if (!token || (!secret && state?.ownLinkClaims?.[itemId] !== true)) return;
    if (!window.confirm('¿Anular tu reserva? Otra persona podrá reservarlo.')) return;
    setBusy(itemId);
    try {
      await releaseItem(token, itemId, secret);
      setSecrets(forgetSecret(token, itemId));
      notify('Reserva anulada.');
    } catch (e) {
      if (e instanceof PublicApiError && (e.status === 403 || e.status === 404)) {
        // Not ours anymore (wiped by the owner, or released elsewhere): forget the stale secret.
        setSecrets(forgetSecret(token, itemId));
        notify(e.status === 404 ? 'Esta reserva ya no existe.' : 'Esta reserva ya no es tuya.');
      } else notify(isRateLimited(e) ? TOO_MANY_CHANGES : 'No se pudo anular la reserva. Inténtalo de nuevo.');
    } finally {
      setBusy(null);
      await refresh();
    }
  }

  async function toggleCheck(itemId: string, checked: boolean) {
    if (!token || !state) return;
    // Optimistic: the box flips at once. Only this item is settled by the answer, and only if it was not
    // ticked again meanwhile (see TickTracker): an older answer must never undo a newer tick.
    const seq = ticks.current.begin(itemId, checked);
    setState((s) => (s ? { ...s, checks: withFlag(s.checks ?? {}, itemId, checked) } : s));
    try {
      const checks = await setSharedCheck(token, itemId, checked);
      if (ticks.current.finish(itemId, seq)) {
        setState((s) => (s ? { ...s, checks: withFlag(s.checks ?? {}, itemId, checks[itemId] === true) } : s));
      }
    } catch (e) {
      if (!ticks.current.finish(itemId, seq)) return;
      notify(isRateLimited(e) ? TOO_MANY_CHANGES : 'No se pudo guardar el cambio.');
      await refresh();
    }
  }

  const mine = useMemo(() => new Set(Object.keys(secrets)), [secrets]);
  const effectiveKind = state?.kind ?? manual?.kind ?? 'manual';

  return (
    <div className="page page--public">
      <header className="app-header">
        <span className="icon-btn icon-btn--spacer" />
        <div className="app-header__title">
          <h1>{manual?.title || 'Manual'}</h1>
        </div>
        <ThemeToggle />
      </header>
      {error === 'gone' ? (
        <main className="container">
          <p className="empty">Este enlace no existe o ha sido revocado.</p>
        </main>
      ) : error ? (
        <main className="container">
          <p className="error" role="alert">No se pudo cargar el manual. Inténtalo de nuevo más tarde.</p>
        </main>
      ) : !manual ? (
        <main className="container">
          <p className="muted">Cargando…</p>
        </main>
      ) : (
        <main className="paper-wrap">
          {effectiveKind === 'gift_list' && (
            <p className="item-note">
              Pulsa «Reservar» en el regalo que vayas a comprar: los demás lo verán como reservado, sin saber quién.
              Podrás anular tu reserva desde cualquier dispositivo en el que abras este mismo enlace.
            </p>
          )}
          <article className="paper">
            <ItemListView
              content={manual.content}
              resolveImageSrc={resolve}
              kind={effectiveKind}
              gift={
                effectiveKind === 'gift_list'
                  ? {
                      claims: state?.claims ?? {},
                      ownLink: state?.ownLinkClaims ?? {},
                      mine,
                      busy,
                      onReserve: setReserving,
                      onRelease: (id) => void release(id),
                    }
                  : undefined
              }
              checklist={
                effectiveKind === 'checklist'
                  ? { checks: state?.checks ?? {}, canCheck: state?.canCheck === true, onToggle: (id, c) => void toggleCheck(id, c) }
                  : undefined
              }
            />
          </article>
          <p className="muted small center">
            Actualizado {formatDate(manual.updatedAt)} ·{' '}
            {effectiveKind === 'checklist' && state?.canCheck ? 'Puedes tachar tareas' : effectiveKind === 'gift_list' ? 'Lista de regalos' : 'Solo lectura'}
          </p>
        </main>
      )}
      {reserving && manual && (
        <ReserveDialog
          title={contentItemTitle(manual.content, reserving)}
          onConfirm={(name) => void reserve(reserving, name)}
          onCancel={() => setReserving(null)}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
