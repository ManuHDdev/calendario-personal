import { useState } from 'react';
import { Link } from 'react-router-dom';
import CocheDialog from '../components/CocheDialog';
import ConfirmDialog from '../components/ConfirmDialog';
import Icono from '../components/Iconos';
import Pagina, { Cargando, ErrorCarga } from '../components/Pagina';
import { formatearKm, textoAvisos } from '../lib/formato';
import { useCarga } from '../lib/useCarga';
import * as api from '../services/api';
import type { CocheResumen } from '../types';

type Dialogo = { tipo: 'nuevo' } | { tipo: 'editar' | 'borrar'; coche: CocheResumen } | null;

export default function InicioPage({ escritura }: { escritura: boolean }) {
  const { datos: coches, error, recargar } = useCarga('coches', api.listarCoches);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const cerrar = () => setDialogo(null);
  const guardado = () => {
    cerrar();
    void recargar();
  };

  return (
    <Pagina>
      {error && <ErrorCarga error={error} onReintentar={recargar} aviso={!!coches} />}
      {!coches && !error && <Cargando />}

      {coches && coches.length === 0 && (
        <div className="centrado">
          <h1>Aún no hay coches</h1>
          <p>{escritura ? 'Añade el primero y empieza a apuntar sus cambios.' : 'Cuando se añada alguno, aparecerá aquí.'}</p>
          {escritura && <button type="button" className="btn btn--primary" onClick={() => setDialogo({ tipo: 'nuevo' })}>Añadir coche</button>}
        </div>
      )}

      {coches && coches.length > 0 && (
        <>
          <div className="cabecera">
            <h1>Mis coches</h1>
            {escritura && (
              <button type="button" className="btn btn--primary" onClick={() => setDialogo({ tipo: 'nuevo' })}>
                <Icono nombre="mas" tam={18} />Añadir coche
              </button>
            )}
          </div>
          <ul className="rejilla">
            {coches.map((c) => {
              const avisos = textoAvisos(c.avisos);
              return (
                <li key={c.id} className="tarjeta">
                  <Link to={`/c/${c.id}`} className="tarjeta__enlace">
                    <h2>{c.nombre}</h2>
                    <span className="matricula">{c.matricula}</span>
                    <span className="tarjeta__pie">
                      {c.kilometros !== null && <span>{formatearKm(c.kilometros)}</span>}
                      {avisos && <span className={c.avisos.vencidas ? 'texto-vencido' : 'texto-pronto'}>{avisos}</span>}
                    </span>
                  </Link>
                  {escritura && (
                    <div className="tarjeta__acciones">
                      <button type="button" className="icon-btn" aria-label={`Editar ${c.nombre}`} onClick={() => setDialogo({ tipo: 'editar', coche: c })}><Icono nombre="lapiz" /></button>
                      <button type="button" className="icon-btn icon-btn--danger" aria-label={`Eliminar ${c.nombre}`} onClick={() => setDialogo({ tipo: 'borrar', coche: c })}><Icono nombre="papelera" /></button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {dialogo?.tipo === 'nuevo' && <CocheDialog onGuardado={guardado} onCerrar={cerrar} />}
      {dialogo?.tipo === 'editar' && <CocheDialog coche={dialogo.coche} onGuardado={guardado} onCerrar={cerrar} />}
      {dialogo?.tipo === 'borrar' && (
        <ConfirmDialog
          title="Eliminar coche"
          confirmLabel="Eliminar"
          danger
          onClose={cerrar}
          onConfirm={async () => { await api.borrarCoche(dialogo.coche.id); guardado(); }}
        >
          <p>Se eliminará <strong>{dialogo.coche.nombre}</strong> ({dialogo.coche.matricula}) con todas sus piezas y su historial.</p>
        </ConfirmDialog>
      )}
    </Pagina>
  );
}
