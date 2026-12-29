import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import Barra from '../../components/Barra';
import Icono from '../../components/Iconos';
import Pagina from '../../components/Pagina';
import { BotonReportar, Explicacion, Imagen, OpcionesCorregidas } from '../../components/Pregunta';
import { esExamen, fechaHora, NOMBRE_MODO, plural, porcentaje } from '../../lib/formato';
import { useCarga } from '../../lib/useCarga';
import * as api from '../../services/api';
import type { Test } from '../../types';

export default function Resultado({ test, aviso }: { test: Test; aviso?: ReactNode }) {
  const { datos: temario } = useCarga('temario', api.obtenerTemario);
  const falladas = test.preguntas.filter((q) => !q.correccion!.acertada);
  const [filtro, setFiltro] = useState<'falladas' | 'todas'>(falladas.length ? 'falladas' : 'todas');
  const examen = esExamen(test.modo);
  const nombreTema = (id: string) => temario?.partes.flatMap((p) => p.temas).find((t) => t.id === id)?.nombre ?? id;
  const temas = [...new Set(test.preguntas.map((q) => q.tema))]
    .map((tema) => {
      const suyas = test.preguntas.filter((q) => q.tema === tema);
      return { tema, total: suyas.length, aciertos: suyas.filter((q) => q.correccion!.acertada).length };
    })
    .sort((a, b) => a.aciertos / a.total - b.aciertos / b.total);
  const visibles = filtro === 'todas' ? test.preguntas : falladas;

  return (
    <Pagina titulo="Resultado" volver={{ a: '/', texto: 'Inicio' }}>
      {aviso}
      <div className="cabecera">
        <div className="cabecera__texto">
          <h1>{!examen ? 'Resultado' : test.aprobado ? 'Aprobado' : 'No aprobado'}</h1>
          <p className="texto-suave">{NOMBRE_MODO[test.modo]} · {fechaHora(test.terminadoAt!)}</p>
        </div>
      </div>

      <ul className="modos">
        {test.partes.map((p) => (
          <li key={p.parte} className="modo">
            <h2>{p.nombre}</h2>
            <p className="nota"><strong>{p.aciertos}</strong> de {p.total}</p>
            {p.aprobada != null && (
              <p className={p.aprobada ? 'veredicto veredicto--bien' : 'veredicto veredicto--mal'}>
                <Icono nombre={p.aprobada ? 'bien' : 'mal'} />{p.aprobada ? 'Aprobada' : 'No aprobada: hacen falta 15'}
              </p>
            )}
          </li>
        ))}
      </ul>

      {temas.length > 0 && (
        <section className="grupo" aria-labelledby="t-temas">
          <h2 id="t-temas">Por tema</h2>
          <ul className="lista">
            {temas.map((t) => (
              <li key={t.tema} className="fila fila--dato">
                <span className="fila__texto">{nombreTema(t.tema)}</span>
                <Barra valor={porcentaje(t.aciertos, t.total)} />
                <span className="fila__valor">{t.aciertos} de {t.total}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {test.preguntas.length === 0 && <p className="vacio">No contestaste ninguna pregunta.</p>}
      {test.preguntas.length > 0 && (
        <section className="grupo" aria-labelledby="t-revision">
          <h2 id="t-revision">Revisión</h2>
          <fieldset className="segmentos">
            <legend className="solo-lector">Preguntas que se muestran</legend>
            {([['falladas', `Falladas (${falladas.length})`], ['todas', `Todas (${test.preguntas.length})`]] as const).map(([id, texto]) => (
              <label key={id}>
                <input type="radio" name="filtro" checked={filtro === id} onChange={() => setFiltro(id)} /><span>{texto}</span>
              </label>
            ))}
          </fieldset>
          {visibles.length === 0 && <p className="vacio">Ningún fallo. ¡Enhorabuena!</p>}
          {visibles.map((q) => (
            <article key={q.n} className="pregunta pregunta--revision">
              <p className="pregunta__tema">
                {test.preguntas.indexOf(q) + 1}. {nombreTema(q.tema)}
                {q.elegidaId === null && <span className="chip chip--mal">Sin contestar</span>}
              </p>
              <h3 className="pregunta__enunciado">{q.enunciado}</h3>
              <Imagen src={q.imagen} />
              <OpcionesCorregidas opciones={q.opciones} elegidaId={q.elegidaId} correctaId={q.correccion!.correctaId} />
              <Explicacion c={q.correccion!} />
              <div className="pregunta__acciones"><BotonReportar preguntaId={q.preguntaId} /></div>
            </article>
          ))}
        </section>
      )}
      {!examen && <p className="texto-suave centro">{plural(test.contestadas, 'pregunta contestada', 'preguntas contestadas')}.</p>}
      <p className="pie"><Link to="/" className="btn btn--primary">Volver al inicio</Link></p>
    </Pagina>
  );
}
