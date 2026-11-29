import { useCallback, useEffect, useState } from 'react';
import { copyText } from '../lib/clipboard';
import { formatDate } from '../lib/format';
import { createShareLink, listShareLinks, revokeShareLink } from '../services/api';
import type { CreatedShareLink, ShareLinkInfo } from '../types';

interface Props {
  manualId: string;
  onClose: () => void;
}

export const absoluteUrl = (path: string, origin = window.location.origin) => `${origin}${path}`;

/**
 * Public links of one manual. A link is shown in full only right after creating it: the server keeps only
 * a hash of the token, so it cannot be displayed again later (create a new one instead).
 */
export default function ShareLinks({ manualId, onClose }: Props) {
  const [links, setLinks] = useState<ShareLinkInfo[] | null>(null);
  const [label, setLabel] = useState('');
  const [created, setCreated] = useState<CreatedShareLink | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      const link = await createShareLink(manualId, label.trim());
      setCreated(link);
      setLabel('');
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
                <button type="button" className="btn btn--danger" onClick={() => void revoke(l)}>
                  Revocar
                </button>
              </li>
            ))}
          </ul>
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
