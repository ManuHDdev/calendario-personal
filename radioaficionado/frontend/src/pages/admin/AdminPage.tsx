import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Pagina, { Cargando, ErrorCarga } from '../../components/Pagina';
import { useCarga } from '../../lib/useCarga';
import * as api from '../../services/api';
import Cola from './Cola';
import Importar from './Importar';
import Lista from './Lista';
import PreguntaDialog from './PreguntaDialog';
import ResumenBanco from './ResumenBanco';

const SECCIONES = { resumen: 'Resumen', preguntas: 'Preguntas', cola: 'Cola', importar: 'Importar y exportar' };
type Seccion = keyof typeof SECCIONES;

export default function AdminPage() {
  const [params, setParams] = useSearchParams();
  const pedida = params.get('ver') as Seccion;
  const seccion = pedida in SECCIONES ? pedida : 'resumen';
  /** Goes up after each change, so that every list loads again. */
  const [version, setVersion] = useState(0);
  const [editar, setEditar] = useState<number | 'nueva' | null>(null);
  const { datos: resumen, error, recargar } = useCarga('resumen', api.resumenBanco);

  const cambiado = () => {
    setVersion((v) => v + 1);
    void recargar();
  };
  const enCola = resumen ? resumen.estados.borrador + resumen.estados.dudosa + resumen.reportesAbiertos : 0;

  return (
    <Pagina titulo="Administración" volver={{ a: '/', texto: 'Inicio' }}>
      <div className="cabecera">
        <h1>Preguntas</h1>
        <button type="button" className="btn btn--primary" onClick={() => setEditar('nueva')}>Nueva pregunta</button>
      </div>
      <nav className="pestanas" aria-label="Secciones de administración">
        {(Object.keys(SECCIONES) as Seccion[]).map((s) => (
          <button key={s} type="button" aria-current={s === seccion ? 'page' : undefined} onClick={() => setParams({ ver: s })}>
            {SECCIONES[s]}{s === 'cola' && enCola > 0 && <span className="contador">{enCola}</span>}
          </button>
        ))}
      </nav>
      {error && <ErrorCarga error={error} onReintentar={recargar} aviso />}
      {!resumen && !error && <Cargando />}
      {resumen && (
        <>
          {seccion === 'resumen' && <ResumenBanco resumen={resumen} />}
          {seccion === 'preguntas' && <Lista resumen={resumen} version={version} onEditar={setEditar} />}
          {seccion === 'cola' && <Cola resumen={resumen} version={version} onEditar={setEditar} onCambio={cambiado} />}
          {seccion === 'importar' && <Importar resumen={resumen} onCambio={cambiado} />}
        </>
      )}
      {editar !== null && resumen && (
        <PreguntaDialog id={editar === 'nueva' ? null : editar} resumen={resumen} onCerrar={() => setEditar(null)}
          onGuardada={() => { setEditar(null); cambiado(); }} />
      )}
    </Pagina>
  );
}
