import { useCallback, useEffect, useState } from 'react';
import ThemeToggle from '../components/ThemeToggle';
import { ensureFontStylesheet } from '../editor/fonts';
import ManualView from '../editor/ManualView';
import { formatDate } from '../lib/format';
import { getSharedManual, publicImageSrc, PublicApiError } from '../services/publicApi';
import type { SharedManual } from '../types';

/**
 * Read-only page for someone holding a share link (/manuales/p/<token>). No Keycloak, no launcher: this
 * module tree never imports services/keycloak.
 */
export default function PublicPage({ token }: { token: string | null }) {
  const [manual, setManual] = useState<SharedManual | null>(null);
  const [error, setError] = useState<'gone' | 'other' | null>(token ? null : 'gone');

  useEffect(() => {
    if (!token) return;
    ensureFontStylesheet();
    getSharedManual(token)
      .then((m) => {
        setManual(m);
        document.title = m.title || 'Manual';
      })
      .catch((e) => setError(e instanceof PublicApiError && e.status === 404 ? 'gone' : 'other'));
  }, [token]);

  const resolve = useCallback((imageId: string) => publicImageSrc(token ?? '', imageId), [token]);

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
          <article className="paper">
            <ManualView content={manual.content} resolveImageSrc={resolve} />
          </article>
          <p className="muted small center">Actualizado {formatDate(manual.updatedAt)} · Solo lectura</p>
        </main>
      )}
    </div>
  );
}
