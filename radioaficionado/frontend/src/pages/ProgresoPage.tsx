import { useState } from 'react';
import { Link } from 'react-router-dom';
import Barra from '../components/Barra';
import Grafica from '../components/Grafica';
import Icono from '../components/Iconos';
import Pagina, { Cargando, ErrorCarga } from '../components/Pagina';
import { fechaHora, NOMBRE_MODO, PARTE_CORTA, plural, porcentaje } from '../lib/formato';
import { useCarga } from '../lib/useCarga';
import * as api from '../services/api';
import type { TestResumen } from '../types';
import { Listo } from './InicioPage';

const resultado = (t: TestResumen) => t.partes.map((p) => `${PARTE_CORTA[p.parte]} ${p.aciertos} de ${p.total}`).join(' · ');

export default function ProgresoPage() {
  const { datos, error, recargar } = useCarga('progreso', async () => {
    const [progreso, historial] = await Promise.all([api.obtenerProgreso(), api.historial(1)]);
    return { progreso, historial };
  });
  const [mas, setMas] = useState<TestResumen[]>([]);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [fallo, setFallo] = useState('');

  if (!datos) {
    return <Pagina titulo="Progreso" volver={{ a: '/', texto: 'Inicio' }}>{error ? <ErrorCarga error={error} onReintentar={recargar} /> : <Cargando />}</Pagina>;
  }
  const { progreso, historial } = datos;
  const tests = [...historial.tests, ...mas];
  const verMas = async () => {
    setCargandoMas(true);
    setFallo('');
    try {
      const r = await api.historial(1 + Math.ceil(tests.length / Math.max(historial.tests.length, 1)));
      // A test finished meanwhile shifts the pages.
      setMas((m) => [...m, ...r.tests.filter((t) => !tests.some((x) => x.id === t.id))]);
    } catch (e) {
      setFallo((e as Error).message);
    } finally {
      setCargandoMas(false);
    }
  };

  return (
    <Pagina titulo="Progreso" volver={{ a: '/', texto: 'Inicio' }}>
      <div className="cabecera"><h1>Tu progreso</h1></div>
      <Listo listo={progreso.listo} />

      <section className="grupo" aria-labelledby="t-evolucion">
        <h2 id="t-evolucion">Evolución de los simulacros completos</h2>
        {progreso.simulacros.length === 0
          ? <p className="vacio">Cuando termines tu primer simulacro completo, verás aquí tu evolución.</p>
          : <Grafica simulacros={progreso.simulacros} />}
      </section>

      <p className="texto-suave">El porcentaje cuenta las preguntas ya corregidas. En los simulacros, las que dejaste en blanco cuentan como falladas; no se cuentan las partes que no empezaste ni las preguntas de práctica sin contestar.</p>
      {progreso.partes.map((p) => {
        const pct = porcentaje(p.aciertos, p.corregidas);
        return (
          <section key={p.id} className="grupo" aria-labelledby={`t-${p.id}`}>
            <h2 id={`t-${p.id}`}>{p.nombre}: {pct === null ? 'sin datos' : `${pct} % de acierto en ${plural(p.corregidas, 'pregunta corregida', 'preguntas corregidas')}`}</h2>
            <ul className="lista">
              {progreso.temas.filter((t) => t.parte === p.id).map((t) => {
                const v = porcentaje(t.aciertos, t.corregidas);
                return (
                  <li key={t.id} className="fila fila--dato">
                    <span className="fila__texto">{t.nombre}</span>
                    <Barra valor={v} />
                    <span className="fila__valor">{v === null ? '—' : `${v} %`}<small>{v === null ? 'sin datos' : `${t.aciertos} de ${t.corregidas}`}</small></span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <section className="grupo" aria-labelledby="t-historial">
        <h2 id="t-historial">Historial</h2>
        {tests.length === 0 && <p className="vacio">Aún no has terminado ningún test.</p>}
        {tests.length > 0 && (
          <ul className="lista">
            {tests.map((t) => (
              <li key={t.id} className="fila">
                <Link to={`/t/${t.id}`} className="fila__enlace">
                  <span className="fila__nombre">
                    {NOMBRE_MODO[t.modo]}
                    {t.aprobado != null && <span className={`chip ${t.aprobado ? 'chip--bien' : 'chip--mal'}`}>{t.aprobado ? 'Aprobado' : 'No aprobado'}</span>}
                  </span>
                  <span className="fila__detalle">{fechaHora(t.terminadoAt!)} · {resultado(t)}</span>
                </Link>
                <span className="fila__flecha"><Icono nombre="siguiente" tam={18} /></span>
              </li>
            ))}
          </ul>
        )}
        {fallo && <p className="form-alert" role="alert">{fallo}</p>}
        {tests.length < historial.total && (
          <p className="pie"><button type="button" className="btn btn--tonal" disabled={cargandoMas} onClick={() => void verMas()}>{cargandoMas ? 'Cargando…' : 'Ver más'}</button></p>
        )}
      </section>
    </Pagina>
  );
}
