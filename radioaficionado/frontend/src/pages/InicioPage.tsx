import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import ConfirmDialog from '../components/ConfirmDialog';
import FormDialog, { Campo } from '../components/FormDialog';
import Icono from '../components/Iconos';
import Pagina, { Cargando, ErrorCarga } from '../components/Pagina';
import { NOMBRE_MODO, NOMBRE_PARTE, plural, porcentaje, reloj } from '../lib/formato';
import { useCarga } from '../lib/useCarga';
import * as api from '../services/api';
import type { NuevoTest, Parte, Progreso, TestActivo } from '../types';

/** The server rejects it too: an immediate correction would give away answers of the exam. */
export const SIN_PRACTICA = 'No disponible mientras tengas un simulacro sin terminar.';

type Dialogo = { tipo: 'examen'; test: NuevoTest } | { tipo: 'repaso' } | null;

export function Listo({ listo }: { listo: Progreso['listo'] }) {
  if (listo.listo) {
    return (
      <p className="listo listo--si" role="status">
        <Icono nombre="bien" /><span><strong>Listo para pedir fecha</strong>Has sacado {listo.aciertos} o más en las dos partes en tus últimos {listo.necesarios} simulacros.</span>
      </p>
    );
  }
  return (
    <p className="listo">
      <span className="listo__puntos" aria-hidden="true">
        {Array.from({ length: listo.necesarios }, (_, i) => <i key={i} className={i < listo.cumplen ? 'lleno' : ''} />)}
      </span>
      <span>{listo.cumplen} de {listo.necesarios} simulacros recientes con {listo.aciertos} o más aciertos en las dos partes. Con los {listo.necesarios}, estarás listo para pedir fecha.</span>
    </p>
  );
}

function detalleActivo(t: TestActivo): string {
  const hechas = `${t.contestadas} de ${t.totalPreguntas} contestadas`;
  const enCurso = t.partes.find((p) => p.estado === 'en_curso');
  if (enCurso?.restanteMs != null) return `${enCurso.nombre} · quedan ${reloj(enCurso.restanteMs)} · ${hechas}`;
  const pendiente = t.partes.find((p) => p.estado === 'pendiente');
  return pendiente ? `Falta empezar ${pendiente.nombre} · ${hechas}` : hechas;
}

export default function InicioPage({ admin }: { admin: boolean }) {
  const navigate = useNavigate();
  const { datos, error, recargar } = useCarga('inicio', async () => {
    const [temario, activos, progreso] = await Promise.all([api.obtenerTemario(), api.testsActivos(), api.obtenerProgreso()]);
    return { temario, activos, progreso };
  });
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [numero, setNumero] = useState('');
  const cerrar = () => setDialogo(null);

  const empezar = async (nuevo: NuevoTest) => {
    try {
      navigate(`/t/${(await api.crearTest(nuevo)).id}`);
    } catch (e) {
      // Started in another tab or device.
      if (e instanceof api.ApiError && e.codigo === 'ExamenEnCurso' && nuevo.modo !== 'repaso') navigate(`/t/${String(e.datos.testId)}`);
      else throw e;
    }
  };

  if (!datos) return <Pagina>{error ? <ErrorCarga error={error} onReintentar={recargar} /> : <Cargando />}</Pagina>;

  const { temario, activos, progreso } = datos;
  const { preguntasPorParte, minutosPorParte, aciertosParaAprobar } = temario.examen;
  const verificadas = (p: Parte) => temario.partes.find((x) => x.id === p)!.temas.reduce((n, t) => n + t.verificadas, 0);
  const faltan = temario.partes.filter((p) => verificadas(p.id) < preguntasPorParte);
  const pendientes = progreso.repaso.tecnica + progreso.repaso.normativa;
  const maxRepaso = Math.min(pendientes, 100);
  const enExamen = activos.examen !== null;
  const examenes = dialogo?.tipo === 'examen' ? dialogo.test : null;

  return (
    <Pagina>
      {error && <ErrorCarga error={error} onReintentar={recargar} aviso />}
      <div className="cabecera">
        <h1>Tu examen de radioaficionado</h1>
      </div>
      <Listo listo={progreso.listo} />

      {[activos.examen, activos.practica].map((t) => t && (
        <section key={t.id} className="continuar" aria-label={`${NOMBRE_MODO[t.modo]} sin terminar`}>
          <div>
            <h2>{NOMBRE_MODO[t.modo]} sin terminar</h2>
            <p>{detalleActivo(t)}</p>
          </div>
          {t !== activos.examen && enExamen
            ? <p>Podrás seguir cuando termines el simulacro.</p>
            : <Link to={`/t/${t.id}`} className="btn btn--primary">Continuar</Link>}
        </section>
      ))}

      {faltan.length > 0 && (
        <p className="aviso-info" role="note">
          Aún no hay preguntas verificadas suficientes para el simulacro:{' '}
          {faltan.map((p) => `${p.nombre} tiene ${verificadas(p.id)} de ${preguntasPorParte}`).join('; ')}.
        </p>
      )}

      <ul className="modos">
        <li className="modo">
          <h2>Simulacro completo</h2>
          <p>Las dos partes como en el examen: {preguntasPorParte} preguntas y {minutosPorParte} minutos en cada una. Corrección al final.</p>
          <button type="button" className="btn btn--primary" disabled={enExamen || faltan.length > 0}
            onClick={() => setDialogo({ tipo: 'examen', test: { modo: 'simulacro' } })}>Empezar simulacro</button>
        </li>
        <li className="modo">
          <h2>Una sola parte</h2>
          <p>{preguntasPorParte} preguntas en {minutosPorParte} minutos. Se aprueba con {aciertosParaAprobar} aciertos.</p>
          <div className="modo__botones">
            {temario.partes.map((p) => (
              <button key={p.id} type="button" className="btn btn--tonal" disabled={enExamen || faltan.includes(p)}
                onClick={() => setDialogo({ tipo: 'examen', test: { modo: 'parte', parte: p.id } })}>{p.nombre}</button>
            ))}
          </div>
        </li>
        <li className="modo">
          <h2>Práctica</h2>
          <p>{enExamen ? SIN_PRACTICA : 'Elige temas y número de preguntas. Cada respuesta se corrige al momento, con su explicación.'}</p>
          {enExamen
            ? <button type="button" className="btn btn--tonal" disabled>Elegir temas</button>
            : <Link to="/practica" className="btn btn--tonal">Elegir temas</Link>}
        </li>
        <li className="modo">
          <h2>Repaso de fallos</h2>
          <p>{enExamen ? SIN_PRACTICA : pendientes === 0
            ? 'No tienes fallos pendientes. Lo que falles aparecerá aquí.'
            : `${plural(pendientes, 'pregunta pendiente', 'preguntas pendientes')}. Cada una sale de la lista con 3 aciertos seguidos.`}</p>
          <button type="button" className="btn btn--tonal" disabled={enExamen || pendientes === 0}
            onClick={() => { setNumero(String(Math.min(20, maxRepaso))); setDialogo({ tipo: 'repaso' }); }}>Repasar</button>
        </li>
      </ul>

      <section className="grupo" aria-labelledby="t-progreso">
        <div className="grupo__titulo">
          <h2 id="t-progreso">Tu progreso</h2>
          <Link to="/progreso" className="btn btn--texto">Ver todo</Link>
        </div>
        <dl className="cifras">
          {progreso.partes.map((p) => {
            const pct = porcentaje(p.aciertos, p.corregidas);
            return (
              <div key={p.id}>
                <dt>{p.nombre}</dt>
                <dd>{pct === null ? '—' : `${pct} %`}<small>{pct === null ? 'Sin datos todavía' : `de acierto en ${plural(p.corregidas, 'pregunta corregida', 'preguntas corregidas')}`}</small></dd>
              </div>
            );
          })}
        </dl>
      </section>

      {admin && <p className="pie"><Link to="/admin" className="btn btn--texto">Administrar preguntas</Link></p>}

      {examenes && (
        <ConfirmDialog
          title={examenes.modo === 'parte' ? NOMBRE_PARTE[examenes.parte] : 'Simulacro completo'}
          confirmLabel="Empezar"
          onClose={cerrar}
          onConfirm={() => empezar(examenes)}
        >
          <p>El cronómetro de {minutosPorParte} minutos empieza ahora y no se puede parar, aunque cierres la página. Las respuestas se guardan solas.</p>
          {examenes.modo === 'simulacro' && <p>Entre una parte y otra puedes descansar.</p>}
        </ConfirmDialog>
      )}
      {dialogo?.tipo === 'repaso' && (
        <FormDialog titulo="Repaso de fallos" guardar="Empezar" onCerrar={cerrar} onGuardar={async () => {
          const n = Number(numero);
          if (!Number.isInteger(n) || n < 1 || n > maxRepaso) throw new Error(`Elige entre 1 y ${maxRepaso} preguntas`);
          await empezar({ modo: 'repaso', numero: n });
        }}>
          <Campo etiqueta="Número de preguntas" ayuda={`Tienes ${pendientes} pendientes. Primero salen las que más has fallado.${activos.practica ? ' Se cerrará la práctica sin terminar.' : ''}`}>
            <input className="input" type="number" inputMode="numeric" min={1} max={maxRepaso} value={numero} onChange={(e) => setNumero(e.target.value)} />
          </Campo>
        </FormDialog>
      )}
    </Pagina>
  );
}
