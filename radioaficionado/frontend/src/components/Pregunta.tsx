import { useState } from 'react';
import { imagenSegura, LETRAS, urlSegura } from '../lib/formato';
import type { Correccion, Opcion } from '../types';
import Icono from './Iconos';
import ReporteDialog from './ReporteDialog';

export function Imagen({ src }: { src: string | null }) {
  const segura = imagenSegura(src);
  return segura ? <img className="pregunta__imagen" src={segura} alt="Figura de la pregunta" /> : null;
}

interface OpcionesProps {
  nombre: string;
  /** Id of the element with the statement. */
  etiquetadoPor: string;
  opciones: Opcion[];
  elegidaId: number | null;
  onElegir: (id: number) => void;
}

/** Native radio buttons: arrows, focus and screen readers work by themselves. */
export function Opciones({ nombre, etiquetadoPor, opciones, elegidaId, onElegir }: OpcionesProps) {
  return (
    <div className="opciones" role="radiogroup" aria-labelledby={etiquetadoPor}>
      {opciones.map((o, i) => (
        <label key={o.id} className="opcion">
          <input type="radio" name={nombre} value={o.id} checked={elegidaId === o.id} onChange={() => onElegir(o.id)} />
          <span className="opcion__letra" aria-hidden="true">{LETRAS[i]}</span>
          <span className="opcion__texto">{o.texto}</span>
        </label>
      ))}
    </div>
  );
}

/** Options once corrected: right and wrong are told by icon and text, not only by colour. */
export function OpcionesCorregidas({ opciones, elegidaId, correctaId }: { opciones: Opcion[]; elegidaId: number | null; correctaId: number }) {
  return (
    <ul className="opciones">
      {opciones.map((o, i) => {
        const buena = o.id === correctaId;
        const tuya = o.id === elegidaId;
        return (
          <li key={o.id} className={`opcion opcion--fija ${buena ? 'opcion--bien' : tuya ? 'opcion--mal' : ''}`}>
            <span className="opcion__letra">{LETRAS[i]}</span>
            <span className="opcion__texto">
              {o.texto}
              {(buena || tuya) && <span className="opcion__nota">{buena ? (tuya ? 'Tu respuesta, correcta' : 'Respuesta correcta') : 'Tu respuesta'}</span>}
            </span>
            {(buena || tuya) && <span className="opcion__icono"><Icono nombre={buena ? 'bien' : 'mal'} /></span>}
          </li>
        );
      })}
    </ul>
  );
}

export function Explicacion({ c }: { c: Correccion }) {
  const url = urlSegura(c.url);
  return (
    <div className="explicacion">
      <p>{c.explicacion}</p>
      <p className="explicacion__fuente">
        {c.referencia && <span>{c.referencia}</span>}
        <span>
          Fuente: {url ? <a href={url} target="_blank" rel="noopener noreferrer">{c.fuente}<span className="solo-lector"> (se abre en otra pestaña)</span></a> : c.fuente}
        </span>
      </p>
    </div>
  );
}

export function BotonReportar({ preguntaId }: { preguntaId: number }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button type="button" className="btn btn--texto btn--suave" onClick={() => setAbierto(true)}>
        <Icono nombre="aviso" tam={18} />Reportar pregunta
      </button>
      {abierto && <ReporteDialog preguntaId={preguntaId} onCerrar={() => setAbierto(false)} />}
    </>
  );
}
