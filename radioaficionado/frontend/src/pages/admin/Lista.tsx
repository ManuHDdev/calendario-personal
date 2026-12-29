import { useEffect, useRef, useState } from 'react';
import { Campo } from '../../components/FormDialog';
import { Cargando, ErrorCarga } from '../../components/Pagina';
import { plural } from '../../lib/formato';
import { useCarga } from '../../lib/useCarga';
import * as api from '../../services/api';
import type { Filtro, Resumen } from '../../types';
import FilaPregunta from './FilaPregunta';
import Filtros, { FILTRO_VACIO } from './Filtros';

const POR_PAGINA = 20;

/** Loads one page of questions again whenever something was changed. */
export function usePreguntas(filtro: Partial<Filtro>, pagina: number, version: number) {
  const carga = useCarga(JSON.stringify([filtro, pagina]), () => api.listarPreguntas(filtro, pagina));
  const { recargar } = carga;
  const vista = useRef(version);
  useEffect(() => {
    if (vista.current === version) return;
    vista.current = version;
    void recargar();
  }, [version, recargar]);
  return carga;
}

export function Paginas({ pagina, total, onIr }: { pagina: number; total: number; onIr: (p: number) => void }) {
  const ultima = Math.max(1, Math.ceil(total / POR_PAGINA));
  if (ultima === 1 && pagina === 1) return null;
  return (
    <nav className="paso" aria-label="Páginas">
      <button type="button" className="btn btn--tonal" disabled={pagina <= 1} onClick={() => onIr(pagina - 1)}>Anterior</button>
      <span className="texto-suave">{pagina} de {ultima}</span>
      <button type="button" className="btn btn--tonal" disabled={pagina >= ultima} onClick={() => onIr(pagina + 1)}>Siguiente</button>
    </nav>
  );
}

export default function Lista({ resumen, version, onEditar }: { resumen: Resumen; version: number; onEditar: (id: number) => void }) {
  const [filtro, setFiltro] = useState<Filtro>(FILTRO_VACIO);
  const [texto, setTexto] = useState('');
  const [pagina, setPagina] = useState(1);
  const cambiar = (f: Filtro) => {
    setFiltro(f);
    setPagina(1);
  };
  useEffect(() => {
    const id = setTimeout(() => {
      setFiltro((f) => (f.texto === texto.trim() ? f : { ...f, texto: texto.trim() }));
      setPagina((p) => (filtro.texto === texto.trim() ? p : 1));
    }, 300);
    return () => clearTimeout(id);
  }, [texto, filtro.texto]);

  const { datos, error, recargar } = usePreguntas(filtro, pagina, version);
  const nombreTema = (id: string) => resumen.temas.find((t) => t.id === id)?.nombre ?? id;

  return (
    <>
      <Campo etiqueta="Buscar" ayuda="En el enunciado, las opciones y la clave. #12 busca por número.">
        <input className="input" type="search" maxLength={200} value={texto} onChange={(e) => setTexto(e.target.value)} />
      </Campo>
      <Filtros resumen={resumen} filtro={filtro} onCambio={cambiar} />
      {error && <ErrorCarga error={error} onReintentar={recargar} aviso />}
      {!datos && !error && <Cargando />}
      {datos && (
        <section className="grupo" aria-label="Resultados">
          <p className="texto-suave" role="status">{plural(datos.total, 'pregunta', 'preguntas')}</p>
          {datos.total === 0 && <p className="vacio">No hay preguntas con esos filtros.</p>}
          {datos.preguntas.length > 0 && (
            <ul className="lista">
              {datos.preguntas.map((p) => (
                <FilaPregunta key={p.id} id={p.id} enunciado={p.enunciado} estado={p.estado} nota={p.nota}
                  detalle={`${nombreTema(p.tema)} · ${p.fuente || 'sin fuente'}`} onEditar={() => onEditar(p.id)} />
              ))}
            </ul>
          )}
          <Paginas pagina={pagina} total={datos.total} onIr={setPagina} />
        </section>
      )}
    </>
  );
}
