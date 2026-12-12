import { useCallback, useEffect, useState } from 'react';
import { copyText } from '../lib/clipboard';
import { formatDate } from '../lib/format';
import { clearClaims, createShareLink, listShareLinks, revokeShareLink, setShareLinkAllowCheck } from '../services/api';
import type { CreatedShareLink, ManualKind, ShareLinkInfo } from '../types';

interface Props {
  manualId: string;
  kind?: ManualKind;
  onClose: () => void;
}

export const absoluteUrl = (path: string, origin = window.location.origin) => `${origin}${path}`;

/**
 * Public links of one manual. A link is shown in full only right after creating it: the server keeps only
 * a hash of the token, so it cannot be displayed again later (create a new one instead).
 */
export default function ShareLinks({ manualId, kind = 'manual', onClose }: Props) {
  const [links, setLinks] = useState<ShareLinkInfo[] | null>(null);
  const [label, setLabel] = useState('');
  const [created, setCreated] = useState<CreatedShareLink | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [allowCheck, setAllowCheck] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setLinks(await listShareLinks(manualId));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar los enlaces');
    }
  }, [manualId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function create() {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const link = await createShareLink(manualId, label.trim(), kind === 'checklist' && allowCheck);
      setCreated(link);
      setLabel('');
      setAllowCheck(false);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear el enlace');
    } finally {
      setBusy(false);
    }
  }

  async function revoke(link: ShareLinkInfo) {
    const name = link.label ? `"${link.label}"` : 'este enlace';
    if (!window.confirm(`¿Revocar ${name}? Quien lo tenga dejará de poder ver el manual. No se puede deshacer.`)) return;
    setError(null);
    try {
      await revokeShareLink(link.id);
      if (created?.id === link.id) setCreated(null);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo revocar el enlace');
    }
  }

  async function toggleAllowCheck(link: ShareLinkInfo) {
    setError(null);
    try {
      await setShareLinkAllowCheck(link.id, !link.allowCheck);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cambiar el permiso');
    }
  }

  async function wipeClaims() {
    if (!window.confirm('¿Borrar todas las reservas de esta lista? No sabrás cuáles había. No se puede deshacer.')) return;
    setError(null);
    setInfo(null);
    try {
      await clearClaims(manualId);
      setInfo('Reservas borradas.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron borrar las reservas');
    }
  }

  const active = links?.filter((l) => l.active) ?? [];
  const revoked = links?.filter((l) => !l.active) ?? [];

  return (
    <div className="overlay" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="share-title">
        <header className="dialog__header">
          <h2 id="share-title">Enlaces públicos</h2>
          <button type="button" className="icon-btn" aria-label="Cerrar" onClick={onClose}>
            ✕
          </button>
        </header>
        <p className="muted">
          Cualquiera con el enlace puede <strong>leer</strong> este manual sin cuenta. No puede editarlo. Puedes revocarlo
          cuando quieras.
        </p>
        {kind === 'gift_list' && (
          <>
            <p className="muted small" data-testid="gift-help">
              Quien tenga el enlace puede <strong>reservar</strong> regalos; los demás los verán como reservados. Para no
              estropear la sorpresa, las reservas se te muestran cuando pasan 2 semanas, con el enlace usado y el nombre
              de quien reservó (si lo dio). Si abres tú el enlace, verás qué está reservado.
            </p>
            <p className="muted small" data-testid="gift-link-tip">
              Consejo: crea un enlace por persona o grupo y ponle un nombre («Tía Ana», «Amigos»): es lo que verás
              junto a cada reserva.
            </p>
          </>
        )}
        {kind === 'checklist' && (
          <p className="muted small">
            Con «Permitir tachar», quien tenga el enlace también podrá marcar tareas como hechas. Sin él, solo las ve.
          </p>
        )}

        <div className="row">
          <input
            className="input"
            placeholder="Nombre del enlace (opcional, p. ej. «Para Ana»)"
            aria-label="Nombre del enlace"
            maxLength={100}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !busy && void create()}
          />
          <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void create()}>
            Crear enlace
          </button>
        </div>
        {kind === 'checklist' && (
          <label className="check-row">
            <input type="checkbox" checked={allowCheck} onChange={(e) => setAllowCheck(e.target.checked)} />
            Permitir tachar
          </label>
        )}

        {created && (
          <div className="share-created" data-testid="created-link">
            <input className="input" readOnly value={absoluteUrl(created.url)} onFocus={(e) => e.target.select()} />
            <button
              type="button"
              className="btn"
              onClick={async () => setCopied(await copyText(absoluteUrl(created.url)))}
            >
              {copied ? 'Copiado ✓' : 'Copiar'}
            </button>
            <p className="warn">Cópialo ahora: por seguridad no se puede volver a mostrar.</p>
          </div>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        {info && <p className="muted" role="status">{info}</p>}

        <h3 className="section-title">Activos ({active.length})</h3>
        {links === null ? (
          <p className="muted">Cargando…</p>
        ) : active.length === 0 ? (
          <p className="muted">No hay enlaces activos.</p>
        ) : (
          <ul className="link-list">
            {active.map((l) => (
              <li key={l.id} className="link-item">
                <div>
                  <strong>{l.label || 'Sin nombre'}</strong>
                  <div className="muted small">
                    Creado {formatDate(l.createdAt)} · Último acceso {formatDate(l.lastUsedAt)}
                  </div>
                </div>
                <div className="link-item__actions">
                  {kind === 'checklist' && (
                    <label className="check-row small" title="Quien tenga este enlace puede marcar tareas">
                      <input
                        type="checkbox"
                        checked={l.allowCheck}
                        aria-label={`Permitir tachar: ${l.label || 'Sin nombre'}`}
                        onChange={() => void toggleAllowCheck(l)}
                      />
                      Permitir tachar
                    </label>
                  )}
                  <button type="button" className="btn btn--danger" onClick={() => void revoke(l)}>
                    Revocar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {kind === 'gift_list' && (
          <div className="row">
            <button type="button" className="btn btn--danger" onClick={() => void wipeClaims()}>
              Borrar todas las reservas
            </button>
          </div>
        )}

        {revoked.length > 0 && (
          <details className="revoked">
            <summary>Revocados ({revoked.length})</summary>
            <ul className="link-list">
              {revoked.map((l) => (
                <li key={l.id} className="link-item link-item--revoked">
                  <span>{l.label || 'Sin nombre'}</span>
                  <span className="muted small">Revocado {formatDate(l.revokedAt)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </div>
  );
}
