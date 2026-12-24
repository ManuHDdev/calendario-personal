import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import CambioDialog from '../components/CambioDialog';
import CocheDialog from '../components/CocheDialog';
import EstadoChip from '../components/EstadoChip';
import Icono from '../components/Iconos';
import KmDialog from '../components/KmDialog';
import Pagina, { Cargando, ErrorCarga } from '../components/Pagina';
import PiezaDialog from '../components/PiezaDialog';
import { CATEGORIAS, formatearKm, hoyMadrid, resumenUltimo } from '../lib/formato';
import { useCarga } from '../lib/useCarga';
import * as api from '../services/api';
import type { Pieza } from '../types';

type Dialogo = { tipo: 'coche' | 'km' | 'pieza' } | { tipo: 'cambio'; pieza: Pieza } | null;

export default function CochePage({ escritura }: { escritura: boolean }) {
  const { cocheId = '' } = useParams();
  const { datos: coche, error, recargar } = useCarga(`coche-${cocheId}`, () => api.obtenerCoche(cocheId));
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const cerrar = () => setDialogo(null);
  const guardado = () => {
    cerrar();
    void recargar();
  };
  const hoy = hoyMadrid();

  return (
    <Pagina titulo={coche?.nombre} volver={{ a: '/', texto: 'Coches' }}>
      {error && <ErrorCarga error={error} onReintentar={recargar} aviso={!!coche} />}
      {!coche && !error && <Cargando />}
      {coche && (
        <>
          <div className="cabecera">
            <div className="cabecera__texto">
              <h1>{coche.nombre}</h1>
              <div className="cabecera__datos">
                <span className="matricula">{coche.matricula}</span>
                {escritura ? (
                  <button type="button" className="km-btn" onClick={() => setDialogo({ tipo: 'km' })}
                    aria-label={coche.kilometros === null ? 'Añadir kilómetros' : `${formatearKm(coche.kilometros)}, editar`}>
                    {coche.kilometros === null ? 'Añadir km' : formatearKm(coche.kilometros)}
                    <Icono nombre="lapiz" tam={15} />
                  </button>
                ) : (
                  coche.kilometros !== null && <span>{formatearKm(coche.kilometros)}</span>
                )}
              </div>
              {coche.notas && <p className="notas">{coche.notas}</p>}
            </div>
            {escritura && (
              <div className="cabecera__acciones">
                <button type="button" className="btn btn--tonal" onClick={() => setDialogo({ tipo: 'coche' })}>Editar</button>
                <button type="button" className="btn btn--primary" onClick={() => setDialogo({ tipo: 'pieza' })}>
                  <Icono nombre="mas" tam={18} />Añadir pieza
                </button>
              </div>
            )}
          </div>

          {coche.piezas.length === 0 && <p className="vacio">Este coche no tiene piezas.</p>}
          {CATEGORIAS.map((cat) => {
            const piezas = coche.piezas.filter((p) => p.categoria === cat.id);
            if (piezas.length === 0) return null;
            return (
              <section key={cat.id} className="grupo" aria-labelledby={`cat-${cat.id}`}>
                <h2 id={`cat-${cat.id}`}>{cat.nombre}</h2>
                <ul className="lista">
                  {piezas.map((p) => (
                    <li key={p.id} className="fila">
                      <Link to={`/c/${coche.id}/p/${p.id}`} className="fila__enlace">
                        <span className="fila__nombre">{p.nombre}<EstadoChip estado={p.estado} /></span>
                        <span className="fila__detalle">{resumenUltimo(p, coche.kilometros, hoy)}</span>
                      </Link>
                      {escritura ? (
                        <button type="button" className="btn btn--texto" aria-label={`Registrar ${p.nombre}`} onClick={() => setDialogo({ tipo: 'cambio', pieza: p })}>Registrar</button>
                      ) : (
                        <span className="fila__flecha"><Icono nombre="siguiente" tam={18} /></span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}

          {dialogo?.tipo === 'coche' && <CocheDialog coche={coche} onGuardado={guardado} onCerrar={cerrar} />}
          {dialogo?.tipo === 'km' && <KmDialog coche={coche} onGuardado={guardado} onCerrar={cerrar} />}
          {dialogo?.tipo === 'pieza' && <PiezaDialog cocheId={coche.id} onGuardado={guardado} onCerrar={cerrar} />}
          {dialogo?.tipo === 'cambio' && <CambioDialog pieza={dialogo.pieza} kmActual={coche.kilometros} onGuardado={guardado} onCerrar={cerrar} />}
        </>
      )}
    </Pagina>
  );
}
