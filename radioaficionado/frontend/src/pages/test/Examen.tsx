import { useEffect, useRef, useState } from 'react';
import ConfirmDialog from '../../components/ConfirmDialog';
import Icono from '../../components/Iconos';
import Pagina from '../../components/Pagina';
import { BotonReportar, Imagen, Opciones } from '../../components/Pregunta';
import { guardar, leer } from '../../lib/almacen';
import { plural, reloj } from '../../lib/formato';
import { useCuentaAtras } from '../../lib/useCuentaAtras';
import { leerPendientes, useGuardado } from '../../lib/useGuardado';
import * as api from '../../services/api';
import type { Test, TestParte } from '../../types';
import type { TestCargado } from '../TestPage';
import Navegador from './Navegador';
import { usePosicion } from './usePosicion';

const REINTENTO_MS = 3000;
const SINCRONIZAR_MS = 60_000;
const AVISOS = [{ ms: 5 * 60_000, texto: 'Quedan 5 minutos' }, { ms: 60_000, texto: 'Queda 1 minuto' }];

/** Announces 5 and 1 minutes left, only when the clock goes through them. */
function useAvisos(restante: number | null) {
  const anterior = useRef(restante);
  const [aviso, setAviso] = useState('');
  useEffect(() => {
    const antes = anterior.current;
    anterior.current = restante;
    if (antes === null || restante === null) return;
    const cruzado = AVISOS.filter((a) => antes > a.ms && restante <= a.ms).at(-1);
    if (cruzado) setAviso(cruzado.texto);
  }, [restante]);
  return aviso;
}

interface Props {
  cargado: TestCargado;
  parte: TestParte;
  onTest: (t: Test) => void;
  onRecargar: () => Promise<Error | null>;
}

/** One timed part. The server keeps the time and the answers; this only shows them and sends changes. */
export default function Examen({ cargado: { test, recibidoEn }, parte, onTest, onRecargar }: Props) {
  const { preguntas } = test;
  const [respuestas, setRespuestas] = useState<Record<number, number | null>>(() => {
    const suyas = new Set(preguntas.map((q) => q.n));
    const sinEnviar = Object.entries(leerPendientes(test.id)).filter(([n]) => suyas.has(Number(n)));
    return { ...Object.fromEntries(preguntas.map((q) => [q.n, q.elegidaId])), ...Object.fromEntries(sinEnviar) };
  });
  const claveMarcas = `radioaficionado:marcas:${test.id}`;
  const [marcas, setMarcas] = useState<number[]>(() => leer<number[]>(claveMarcas, []));
  const { i, setI, enunciadoRef } = usePosicion(Math.max(0, preguntas.findIndex((q) => respuestas[q.n] === null)));
  const [dialogo, setDialogo] = useState<'entregar' | 'terminar' | 'navegador' | null>(null);
  /** Server answer (its `recibidoEn`) whose time ran out: a newer one puts the exam back in motion. */
  const [agotadaLa, setAgotadaLa] = useState<number | null>(null);
  const agotado = agotadaLa === recibidoEn;

  const guardado = useGuardado(test.id, () => void onRecargar());
  const { anotar } = guardado;
  useEffect(() => {
    const suyas = new Set(preguntas.map((q) => q.n));
    const sinEnviar = Object.fromEntries(Object.entries(leerPendientes(test.id)).filter(([n]) => suyas.has(Number(n))));
    if (Object.keys(sinEnviar).length) anotar(sinEnviar);
    // Only when the part is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const restante = useCuentaAtras(parte.restanteMs, recibidoEn, () => setAgotadaLa(recibidoEn));
  const aviso = useAvisos(restante);

  // Time over here: send what is left and ask the server, which has delivered the part if it really is over. If it
  // is not, its answer brings the real time left and the exam goes on. This never delivers by itself.
  const { vaciar } = guardado;
  useEffect(() => {
    if (!agotado) return;
    let vivo = true;
    let id = 0;
    const consultar = async () => {
      await vaciar();
      if (!vivo) return;
      const fallo = await onRecargar();
      if (fallo && vivo) id = window.setTimeout(consultar, REINTENTO_MS);
    };
    void consultar();
    return () => {
      vivo = false;
      clearTimeout(id);
    };
  }, [agotado, onRecargar, vaciar]);

  // The count may stop while the device sleeps: get the real time on return, and now and then just in case.
  useEffect(() => {
    const sincronizar = () => {
      if (document.visibilityState === 'visible') void onRecargar();
    };
    document.addEventListener('visibilitychange', sincronizar);
    const id = setInterval(sincronizar, SINCRONIZAR_MS);
    return () => {
      document.removeEventListener('visibilitychange', sincronizar);
      clearInterval(id);
    };
  }, [onRecargar]);

  const responder = (n: number, opcion: number | null) => {
    if (agotado) return;
    setRespuestas((r) => ({ ...r, [n]: opcion }));
    anotar({ [n]: opcion });
  };
  const marcar = (n: number) =>
    setMarcas((m) => {
      const nuevas = m.includes(n) ? m.filter((x) => x !== n) : [...m, n];
      guardar(claveMarcas, nuevas);
      return nuevas;
    });
  const conTodoGuardado = async (accion: () => Promise<Test>) => {
    if (!(await guardado.vaciar())) throw new Error('Hay respuestas sin guardar. Comprueba la conexión e inténtalo de nuevo.');
    onTest(await accion());
  };

  const q = preguntas[i];
  const blancos = preguntas.filter((x) => respuestas[x.n] === null).length;
  const marcada = marcas.includes(q.n);
  const pocoTiempo = restante !== null && restante <= 5 * 60_000;
  const quedaOtra = test.partes.some((p) => p.estado === 'pendiente');

  return (
    <Pagina titulo={parte.nombre} volver={{ a: '/', texto: 'Salir' }}>
      <div className="barra-test">
        <button type="button" className="btn btn--tonal" aria-label={`Pregunta ${i + 1} de ${preguntas.length}. Ver todas`} onClick={() => setDialogo('navegador')}>
          <Icono nombre="rejilla" tam={18} />{i + 1} / {preguntas.length}
        </button>
        <span className={`cronometro ${pocoTiempo ? 'cronometro--poco' : ''}`} role="timer" aria-label={`Tiempo restante: ${reloj(restante ?? 0)}`}>
          <Icono nombre="reloj" tam={18} />{reloj(restante ?? 0)}
        </span>
        <button type="button" className="btn btn--primary" disabled={agotado} onClick={() => setDialogo('entregar')}>Entregar</button>
      </div>
      <progress className="avance" max={preguntas.length} value={preguntas.length - blancos} aria-label="Preguntas contestadas" />
      <p className="solo-lector" aria-live="assertive">{aviso}</p>

      {agotado && <p className="aviso-info" role="alert">Se ha acabado el tiempo. Comprobando la entrega…</p>}
      {guardado.error && !agotado && (
        <div className="aviso" role="alert">
          <p>{plural(guardado.sinGuardar, 'respuesta sin guardar', 'respuestas sin guardar')}. {guardado.error} Se reintenta automáticamente.</p>
          <button type="button" className="btn btn--tonal" onClick={() => void guardado.reintentar()}>Reintentar</button>
        </div>
      )}

      <article className="pregunta">
        <h1 id="enunciado" ref={enunciadoRef} tabIndex={-1} className="pregunta__enunciado"><span className="solo-lector">Pregunta {i + 1}. </span>{q.enunciado}</h1>
        <Imagen src={q.imagen} />
        <Opciones nombre={`q${q.n}`} etiquetadoPor="enunciado" opciones={q.opciones} elegidaId={respuestas[q.n]} onElegir={(id) => responder(q.n, id)} />
        <div className="pregunta__acciones">
          <button type="button" className="btn btn--texto" aria-pressed={marcada} onClick={() => marcar(q.n)}>
            <Icono nombre="bandera" tam={18} />{marcada ? 'Marcada' : 'Marcar para revisar'}
          </button>
          {respuestas[q.n] !== null && <button type="button" className="btn btn--texto" onClick={() => responder(q.n, null)}>Dejar en blanco</button>}
          <BotonReportar key={q.preguntaId} preguntaId={q.preguntaId} />
        </div>
      </article>

      <nav className="paso" aria-label="Moverse entre preguntas">
        <button type="button" className="btn btn--tonal" disabled={i === 0} onClick={() => setI(i - 1)}>Anterior</button>
        {i < preguntas.length - 1
          ? <button type="button" className="btn btn--primary" onClick={() => setI(i + 1)}>Siguiente</button>
          : <button type="button" className="btn btn--primary" disabled={agotado} onClick={() => setDialogo('entregar')}>Entregar</button>}
      </nav>
      {quedaOtra && <p className="pie"><button type="button" className="btn btn--texto" onClick={() => setDialogo('terminar')}>Terminar el simulacro ahora</button></p>}

      {dialogo === 'navegador' && (
        <Navegador actual={i} onIr={setI} onCerrar={() => setDialogo(null)}
          preguntas={preguntas.map((x, k) => ({
            etiqueta: k + 1,
            estado: respuestas[x.n] === null ? 'en blanco' : 'contestada',
            clase: respuestas[x.n] === null ? '' : 'es-contestada',
            marcada: marcas.includes(x.n),
          }))} />
      )}
      {dialogo === 'entregar' && !agotado && (
        <ConfirmDialog title={`Entregar ${parte.nombre}`} confirmLabel="Entregar" cancelLabel="Seguir" onClose={() => setDialogo(null)}
          onConfirm={() => conTodoGuardado(() => api.entregarParte(test.id, parte.parte))}>
          <p>{blancos === 0 ? 'Has contestado todas las preguntas.' : <>Dejas <strong>{plural(blancos, 'pregunta en blanco', 'preguntas en blanco')}</strong>. Cuentan como no acertadas y los fallos no restan.</>}</p>
          <p>Después de entregar no podrás cambiar nada.{quedaOtra && ' La corrección sale al terminar las dos partes.'}</p>
        </ConfirmDialog>
      )}
      {dialogo === 'terminar' && !agotado && (
        <ConfirmDialog title="Terminar el simulacro" confirmLabel="Terminar ahora" cancelLabel="Seguir" danger onClose={() => setDialogo(null)}
          onConfirm={() => conTodoGuardado(() => api.terminarTest(test.id))}>
          <p>Se entrega esta parte como está y la otra cuenta con 0 aciertos. ¿Quieres salir y seguir luego? Usa «Salir»: el cronómetro sigue en marcha, pero no pierdes nada.</p>
        </ConfirmDialog>
      )}
    </Pagina>
  );
}
