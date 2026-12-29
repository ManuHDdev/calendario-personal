import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../services/api';
import BunkerLauncher from './BunkerLauncher';
import Icono from './Iconos';
import ThemeToggle from './ThemeToggle';

interface Props {
  /** Browser tab title. */
  titulo?: string;
  volver?: { a: string; texto: string };
  children: ReactNode;
}

export default function Pagina({ titulo, volver, children }: Props) {
  useEffect(() => {
    document.title = titulo ? `${titulo} · Radioaficionado` : 'Radioaficionado';
  }, [titulo]);

  return (
    <>
      <header className="barra">
        <div className="barra__inner">
          {volver ? (
            <Link to={volver.a} className="barra__volver"><Icono nombre="volver" /><span>{volver.texto}</span></Link>
          ) : (
            <span className="barra__marca">Radioaficionado</span>
          )}
          <div className="barra__acciones"><ThemeToggle /><BunkerLauncher /></div>
        </div>
      </header>
      <main className="pagina">{children}</main>
    </>
  );
}

export function Cargando() {
  return <div className="centrado"><div className="spinner" role="status" aria-label="Cargando" /></div>;
}

/** Full-page error when there is nothing to show; a discreet notice when a refresh failed over old data. */
export function ErrorCarga({ error, onReintentar, aviso }: { error: Error; onReintentar: () => void; aviso?: boolean }) {
  const noExiste = error instanceof ApiError && (error.status === 404 || error.status === 400);
  if (noExiste && !aviso) {
    return (
      <div className="centrado">
        <h1>No encontrado</h1>
        <p>{error.message}</p>
        <Link to="/" className="btn btn--tonal">Volver al inicio</Link>
      </div>
    );
  }
  return (
    <div className={aviso ? 'aviso' : 'centrado'} role="alert">
      <p>{error.message}</p>
      <button type="button" className="btn btn--tonal" onClick={onReintentar}>Reintentar</button>
    </div>
  );
}
