import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { canRead, canWrite } from './lib/roles';
import keycloak from './services/keycloak';
import './styles/globals.css';
import './styles/app.css';

const root = createRoot(document.getElementById('root')!);
root.render(<div className="boot"><div className="spinner" role="status" aria-label="Cargando" /></div>);

keycloak
  .init({ onLoad: 'login-required', checkLoginIframe: false })
  .then((authenticated) => {
    if (!authenticated) {
      void keycloak.login();
      return;
    }
    keycloak.onTokenExpired = () => {
      keycloak.updateToken(30).catch(() => keycloak.login());
    };
    const roles =
      (keycloak.tokenParsed as { realm_access?: { roles?: string[] } } | undefined)?.realm_access?.roles ?? [];
    root.render(
      canRead(roles) ? (
        <StrictMode>
          <App escritura={canWrite(roles)} />
        </StrictMode>
      ) : (
        <div className="boot">
          <h1>Acceso denegado</h1>
          <p>No tienes permiso para Coches.</p>
          <button type="button" className="btn btn--primary" onClick={() => void keycloak.logout()}>Cerrar sesión</button>
        </div>
      ),
    );
  })
  .catch(() => {
    root.render(
      <div className="boot">
        <p role="alert">No se ha podido conectar con el servidor de autenticación.</p>
        <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>Reintentar</button>
      </div>,
    );
  });
