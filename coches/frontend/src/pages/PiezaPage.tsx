import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import CambioDialog from '../components/CambioDialog';
import ConfirmDialog from '../components/ConfirmDialog';
import EstadoChip from '../components/EstadoChip';
import Icono from '../components/Iconos';
import Pagina, { Cargando, ErrorCarga } from '../components/Pagina';
import PiezaDialog from '../components/PiezaDialog';
import {
  formatearCoste, formatearFecha, formatearKm, hoyMadrid, textoProximo, textoRecordatorio, tiempoDesde,
} from '../lib/formato';
import { useCarga } from '../lib/useCarga';
import * as api from '../services/api';
import type { Cambio } from '../types';

type Dialogo = { tipo: 'nuevo' | 'pieza' | 'borrarPieza' } | { tipo: 'editar' | 'borrar'; cambio: Cambio } | null;

export default function PiezaPage({ escritura }: { escritura: boolean }) {
  const { cocheId = '', piezaId = '' } = useParams();
  const navigate = useNavigate();
  const { datos: pieza, error, recargar } = useCarga(`pieza-${cocheId}-${piezaId}`, async () => {
    const p = await api.obtenerPieza(piezaId);
    if (String(p.cocheId) !== cocheId) throw new api.ApiError(404, 'La pieza no existe o se ha eliminado');
    return p;
  });
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const cerrar = () => setDialogo(null);
  const guardado = () => {
    cerrar();
    void recargar();
  };
  const hoy = hoyMadrid();
  const recordatorio = pieza && textoRecordatorio(pieza);
  const proximo = pieza && textoProximo(pieza);

  return (
    <Pagina titulo={pieza && `${pieza.nombre}, ${pieza.coche.nombre}`} volver={{ a: `/c/${cocheId}`, texto: pieza?.coche.nombre ?? 'Coche' }}>
      {error && <ErrorCarga error={error} onReintentar={recargar} aviso={!!pieza} />}
      {!pieza && !error && <Cargando />}
      {pieza && (
        <>
          <div className="cabecera">
            <div className="cabecera__texto">
              <h1>{pieza.nombre}</h1>
              <div className="cabecera__datos">
                <EstadoChip estado={pieza.estado} />
                <span>{recordatorio ?? 'Sin recordatorio'}</span>
              </div>
              {proximo && <p className="notas">Próximo: {proximo}</p>}
              {pieza.ultimoCambio && pieza.intervaloKm !== null && (pieza.proximoKm === null || pieza.coche.kilometros === null) && (
                <p className="notas">
                  Para avisar por kilómetros faltan los {pieza.proximoKm === null ? 'del último registro' : 'actuales del coche'}.
                </p>
              )}
            </div>
            {escritura && (
              <div className="cabecera__acciones">
                <button type="button" className="icon-btn icon-btn--danger" aria-label="Eliminar pieza" onClick={() => setDialogo({ tipo: 'borrarPieza' })}><Icono nombre="papelera" /></button>
                <button type="button" className="btn btn--tonal" onClick={() => setDialogo({ tipo: 'pieza' })}>Editar</button>
                <button type="button" className="btn btn--primary" onClick={() => setDialogo({ tipo: 'nuevo' })}>Registrar</button>
              </div>
            )}
          </div>

          <section className="grupo" aria-labelledby="historial">
            <h2 id="historial">Historial</h2>
            {pieza.cambios.length === 0 ? (
              <p className="vacio">Sin registros</p>
            ) : (
              <ul className="lista">
                {pieza.cambios.map((c) => {
                  const detalle = [
                    c.kilometros !== null && formatearKm(c.kilometros),
                    c.coste !== null && formatearCoste(c.coste),
                    c.taller,
                  ].filter(Boolean).join(' · ');
                  const fecha = formatearFecha(c.fecha);
                  return (
                    <li key={c.id} className="fila">
                      <div className="fila__texto">
                        <span className="fila__nombre">{fecha}<span className="fila__hace">{tiempoDesde(c.fecha, hoy)}</span></span>
                        {detalle && <span className="fila__detalle">{detalle}</span>}
                        {c.notas && <span className="fila__detalle fila__notas">{c.notas}</span>}
                      </div>
                      {escritura && (
                        <div className="fila__acciones">
                          <button type="button" className="icon-btn" aria-label={`Editar registro del ${fecha}`} onClick={() => setDialogo({ tipo: 'editar', cambio: c })}><Icono nombre="lapiz" /></button>
                          <button type="button" className="icon-btn icon-btn--danger" aria-label={`Eliminar registro del ${fecha}`} onClick={() => setDialogo({ tipo: 'borrar', cambio: c })}><Icono nombre="papelera" /></button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {dialogo?.tipo === 'nuevo' && <CambioDialog pieza={pieza} kmActual={pieza.coche.kilometros} onGuardado={guardado} onCerrar={cerrar} />}
          {dialogo?.tipo === 'editar' && <CambioDialog pieza={pieza} kmActual={pieza.coche.kilometros} cambio={dialogo.cambio} onGuardado={guardado} onCerrar={cerrar} />}
          {dialogo?.tipo === 'pieza' && <PiezaDialog cocheId={pieza.cocheId} pieza={pieza} onGuardado={guardado} onCerrar={cerrar} />}
          {dialogo?.tipo === 'borrar' && (
            <ConfirmDialog title="Eliminar registro" confirmLabel="Eliminar" danger onClose={cerrar}
              onConfirm={async () => { await api.borrarCambio(dialogo.cambio.id); guardado(); }}>
              <p>Se eliminará el registro del <strong>{formatearFecha(dialogo.cambio.fecha)}</strong>. Los kilómetros del coche no cambian.</p>
            </ConfirmDialog>
          )}
          {dialogo?.tipo === 'borrarPieza' && (
            <ConfirmDialog title="Eliminar pieza" confirmLabel="Eliminar" danger onClose={cerrar}
              onConfirm={async () => { await api.borrarPieza(pieza.id); navigate(`/c/${cocheId}`, { replace: true }); }}>
              <p>Se eliminará <strong>{pieza.nombre}</strong> de {pieza.coche.nombre} con todo su historial.</p>
            </ConfirmDialog>
          )}
        </>
      )}
    </Pagina>
  );
}
