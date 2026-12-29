import { useEffect, useState } from 'react';
import FormDialog, { Campo } from '../../components/FormDialog';
import { Cargando, ErrorCarga } from '../../components/Pagina';
import { fechaHora, NOMBRE_MOTIVO } from '../../lib/formato';
import { useCarga } from '../../lib/useCarga';
import * as api from '../../services/api';
import type { Estado, Resumen } from '../../types';
import FilaPregunta from './FilaPregunta';
import { Paginas, usePreguntas } from './Lista';

interface Props {
  resumen: Resumen;
  version: number;
  onEditar: (id: number) => void;
  onCambio: () => void;
}
interface Acciones {
  ocupada: number | null;
  cambiar: (id: number, estado: Estado) => void;
  dudar: (id: number) => void;
}

function Pendientes({ titulo, estado, vacio, resumen, version, onEditar, acciones }: Omit<Props, 'onCambio'> & {
  titulo: string; estado: 'dudosa' | 'borrador'; vacio: string; acciones: Acciones;
}) {
  const [pagina, setPagina] = useState(1);
  const { datos, error, recargar } = usePreguntas({ estado }, pagina, version);
  // The last one of the page was resolved.
  useEffect(() => {
    if (datos && datos.preguntas.length === 0 && pagina > 1) setPagina(pagina - 1);
  }, [datos, pagina]);
  return (
    <section className="grupo" aria-label={titulo}>
      <h2>{titulo} ({resumen.estados[estado]})</h2>
      {error && <ErrorCarga error={error} onReintentar={recargar} aviso />}
      {!datos && !error && <Cargando />}
      {datos?.total === 0 && <p className="vacio">{vacio}</p>}
      {datos && datos.preguntas.length > 0 && (
        <ul className="lista">
          {datos.preguntas.map((p) => (
            <FilaPregunta key={p.id} id={p.id} enunciado={p.enunciado} estado={p.estado} nota={p.nota}
              detalle={resumen.temas.find((t) => t.id === p.tema)?.nombre ?? p.tema} onEditar={() => onEditar(p.id)}>
              <button type="button" className="btn btn--tonal" disabled={acciones.ocupada === p.id} onClick={() => acciones.cambiar(p.id, 'verificada')}>Verificar</button>
              {estado === 'borrador' && <button type="button" className="btn btn--texto" disabled={acciones.ocupada === p.id} onClick={() => acciones.dudar(p.id)}>Dudosa</button>}
              <button type="button" className="btn btn--texto" disabled={acciones.ocupada === p.id} onClick={() => acciones.cambiar(p.id, 'retirada')}>Retirar</button>
            </FilaPregunta>
          ))}
        </ul>
      )}
      {datos && <Paginas pagina={pagina} total={datos.total} onIr={setPagina} />}
    </section>
  );
}

export default function Cola({ resumen, version, onEditar, onCambio }: Props) {
  const { datos: reportes, error, recargar } = useCarga(`reportes-${version}`, api.listarReportes);
  const [ocupada, setOcupada] = useState<number | null>(null);
  const [fallo, setFallo] = useState('');
  const [dudar, setDudar] = useState<number | null>(null);
  const [nota, setNota] = useState('');

  const hacer = async (id: number, accion: () => Promise<unknown>) => {
    setOcupada(id);
    setFallo('');
    try {
      await accion();
      onCambio();
    } catch (e) {
      setFallo(`Pregunta #${id}: ${(e as Error).message}`);
    } finally {
      setOcupada(null);
    }
  };
  const acciones: Acciones = {
    ocupada,
    cambiar: (id, estado) => void hacer(id, () => api.cambiarEstado(id, estado)),
    dudar: (id) => { setNota(''); setDudar(id); },
  };
  const comun = { resumen, version, onEditar, acciones };

  return (
    <>
      {fallo && <p className="form-alert" role="alert">{fallo}</p>}
      <section className="grupo" aria-label="Avisos de los usuarios">
        <h2>Avisos de los usuarios ({resumen.reportesAbiertos})</h2>
        {error && <ErrorCarga error={error} onReintentar={recargar} aviso />}
        {reportes?.length === 0 && <p className="vacio">No hay avisos abiertos.</p>}
        {reportes && reportes.length > 0 && (
          <ul className="lista">
            {reportes.map((r) => (
              <FilaPregunta key={r.id} id={r.preguntaId} enunciado={r.enunciado} estado={r.estadoPregunta} detalle={fechaHora(r.createdAt)}
                nota={`${NOMBRE_MOTIVO[r.motivo]}${r.comentario ? `: ${r.comentario}` : ''}`} onEditar={() => onEditar(r.preguntaId)}>
                <button type="button" className="btn btn--tonal" disabled={ocupada === r.preguntaId} onClick={() => void hacer(r.preguntaId, () => api.resolverReporte(r.id))}>Resuelto</button>
                {r.estadoPregunta !== 'dudosa' && <button type="button" className="btn btn--texto" disabled={ocupada === r.preguntaId} onClick={() => acciones.dudar(r.preguntaId)}>Dudosa</button>}
                {r.estadoPregunta !== 'retirada' && <button type="button" className="btn btn--texto" disabled={ocupada === r.preguntaId} onClick={() => acciones.cambiar(r.preguntaId, 'retirada')}>Retirar</button>}
              </FilaPregunta>
            ))}
          </ul>
        )}
      </section>
      <Pendientes titulo="Dudosas" estado="dudosa" vacio="No hay preguntas dudosas." {...comun} />
      <Pendientes titulo="Borradores" estado="borrador" vacio="No hay borradores." {...comun} />
      {dudar !== null && (
        <FormDialog titulo="Marcar como dudosa" onCerrar={() => setDudar(null)} onGuardar={async () => {
          if (!nota.trim()) throw new Error('Explica por qué es dudosa');
          await api.cambiarEstado(dudar, 'dudosa', nota.trim());
          setDudar(null);
          onCambio();
        }}>
          <Campo etiqueta="¿Por qué es dudosa?" ayuda="Dejará de salir en los tests hasta que se verifique.">
            <textarea className="input" rows={3} maxLength={2000} value={nota} onChange={(e) => setNota(e.target.value)} />
          </Campo>
        </FormDialog>
      )}
    </>
  );
}
