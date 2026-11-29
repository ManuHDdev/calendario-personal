import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { canRead } from './lib/roles';
import PublicPage from './pages/PublicPage';
import keycloak from './services/keycloak';
import { isPublicPath, tokenFromPath } from './services/publicApi';
import './styles/globals.css';
import './styles/app.css';

const root = createRoot(document.getElementById('root')!);

root.render(
  <div className="boot">
    <div className="spinner" />
  </div>,
);

// Public share page (/manuales/p/<token>): a reader with no account. It must never touch Keycloak, so this
// branch runs before keycloak.init() and renders on its own.
if (isPublicPath(window.location.pathname)) {
  root.render(
    <StrictMode>
      <PublicPage token={tokenFromPath(window.location.pathname)} />
    </StrictMode>,
  );
} else {
  keycloak
    .init({ onLoad: 'login-required', checkLoginIframe: false })
    .then((authenticated) => {
      if (!authenticated) {
        keycloak.login();
        return;
      }

      // Keep the token fresh: editor image URLs carry it as ?token=.
      keycloak.onTokenExpired = () => {
        keycloak.updateToken(30).catch(() => keycloak.login());
      };

      const roles: string[] =
        (keycloak.tokenParsed as { realm_access?: { roles?: string[] } })?.realm_access?.roles ?? [];

      if (!canRead(roles)) {
        root.render(
          <div className="boot boot--column">
            <p className="boot__title">Acceso denegado</p>
            <p className="muted">No tienes permiso para Manuales.</p>
            <button type="button" className="btn btn--primary" onClick={() => keycloak.logout()}>
              Cerrar sesión
            </button>
          </div>,
        );
        return;
      }

      root.render(
        <StrictMode>
          <App />
        </StrictMode>,
      );
    })
    .catch(() => {
      root.render(
        <div className="boot">
          <p className="error">Error al conectar con el servidor de autenticación.</p>
        </div>,
      );
    });
}
