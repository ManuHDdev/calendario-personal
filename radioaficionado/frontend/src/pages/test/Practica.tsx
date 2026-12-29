import { useEffect, useRef, useState } from 'react';
import ConfirmDialog from '../../components/ConfirmDialog';
import Icono from '../../components/Iconos';
import Pagina from '../../components/Pagina';
import { BotonReportar, Explicacion, Imagen, Opciones, OpcionesCorregidas } from '../../components/Pregunta';
import { NOMBRE_MODO, plural } from '../../lib/formato';
import * as api from '../../services/api';
import type { Correccion, Test } from '../../types';
import Navegador from './Navegador';
import { usePosicion } from './usePosicion';

type Corregida = { elegidaId: number; c: Correccion };

/** Practice and review: choose, check and read the explanation. Each answer is final. */
export default function Practica({ test, onTest, onRecargar }: { test: Test; onTest: (t: Test) => void; onRecargar: () => Promise<Error | null> }) {
  const { preguntas } = test;
  const [corregidas, setCorregidas] = useState<Record<number, Corregida>>(() =>
    Object.fromEntries(preguntas.filter((q) => q.correccion).map((q) => [q.n, { elegidaId: q.elegidaId!, c: q.correccion! }])));
  const { i, setI, enunciadoRef } = usePosicion(Math.max(0, preguntas.findIndex((q) => !q.correccion)));
  const [elegida, setElegida] = useState<number | null>(null);
  const [comprobando, setComprobando] = useState(false);
  const [error, setError] = useState('');
  const [dialogo, setDialogo] = useState<'navegador' | 'terminar' | null>(null);
  const [cargandoFin, setCargandoFin] = useState(false);
  const veredictoRef = useRef<HTMLParagraphElement>(null);

  const q = preguntas[i];
  const hecha = corregidas[q.n];
  const n = Object.keys(corregidas).length;
  const completa = n === preguntas.length;
  const aciertos = Object.values(corregidas).filter((x) => x.c.acertada).length;

  const ir = (k: number) => {
    setElegida(null);
    setError('');
    setI(k);
  };
  const comprobar = async () => {
    if (elegida === null) return;
    setComprobando(true);
    setError('');
    try {
      const r = await api.responder(test.id, q.n, elegida);
      setCorregidas((c) => ({ ...c, [q.n]: { elegidaId: elegida, c: r.correccion! } }));
    } catch (e) {
      // Answered or closed from another tab: show what the server has.
      if (e instanceof api.ApiError && e.status === 409) await onRecargar();
      setError((e as Error).message);
    } finally {
      setComprobando(false);
    }
  };
  const idHecha = hecha ? q.n : null;
  useEffect(() => {
    if (idHecha !== null) veredictoRef.current?.focus();
  }, [idHecha]);

  const verResultado = async () => {
    setCargandoFin(true);
    setError('');
    const fallo = await onRecargar();
    if (fallo) setError(`No se ha podido cargar el resultado. ${fallo.message}`);
    setCargandoFin(false);
  };
  const terminar = async () => onTest(await api.terminarTest(test.id));

  return (
    <Pagina titulo={NOMBRE_MODO[test.modo]} volver={{ a: '/', texto: 'Salir' }}>
      <div className="barra-test">
        <button type="button" className="btn btn--tonal" aria-label={`Pregunta ${i + 1} de ${preguntas.length}. Ver todas`} onClick={() => setDialogo('navegador')}>
          <Icono nombre="rejilla" tam={18} />{i + 1} / {preguntas.length}
        </button>
        <span className="cronometro">{plural(aciertos, 'acierto', 'aciertos')} de {n}</span>
        {completa
          ? <button type="button" className="btn btn--primary" disabled={cargandoFin} onClick={() => void verResultado()}>Ver resultado</button>
          : <button type="button" className="btn btn--tonal" onClick={() => setDialogo('terminar')}>Terminar</button>}
      </div>
      <progress className="avance" max={preguntas.length} value={n} aria-label="Preguntas contestadas" />

      <article className="pregunta">
        <h1 id="enunciado" ref={enunciadoRef} tabIndex={-1} className="pregunta__enunciado"><span className="solo-lector">Pregunta {i + 1}. </span>{q.enunciado}</h1>
        <Imagen src={q.imagen} />
        {hecha ? (
          <>
            <OpcionesCorregidas opciones={q.opciones} elegidaId={hecha.elegidaId} correctaId={hecha.c.correctaId} />
            <p ref={veredictoRef} tabIndex={-1} role="status" className={`veredicto ${hecha.c.acertada ? 'veredicto--bien' : 'veredicto--mal'}`}>
              <Icono nombre={hecha.c.acertada ? 'bien' : 'mal'} />{hecha.c.acertada ? 'Correcta' : 'Incorrecta'}
            </p>
            <Explicacion c={hecha.c} />
          </>
        ) : (
          <Opciones nombre={`q${q.n}`} etiquetadoPor="enunciado" opciones={q.opciones} elegidaId={elegida} onElegir={setElegida} />
        )}
        {error && <p className="form-alert" role="alert">{error}</p>}
        <div className="pregunta__acciones"><BotonReportar key={q.preguntaId} preguntaId={q.preguntaId} /></div>
      </article>

      <nav className="paso" aria-label="Moverse entre preguntas">
        <button type="button" className="btn btn--tonal" disabled={i === 0} onClick={() => ir(i - 1)}>Anterior</button>
        {!hecha ? (
          <button type="button" className="btn btn--primary" disabled={elegida === null || comprobando} onClick={() => void comprobar()}>{comprobando ? 'Un momento…' : 'Comprobar'}</button>
        ) : completa ? (
          <button type="button" className="btn btn--primary" disabled={cargandoFin} onClick={() => void verResultado()}>Ver resultado</button>
        ) : (
          <button type="button" className="btn btn--primary"
            onClick={() => ir([...preguntas.keys()].map((k) => (i + 1 + k) % preguntas.length).find((k) => !corregidas[preguntas[k].n])!)}>Siguiente</button>
        )}
      </nav>

      {dialogo === 'navegador' && (
        <Navegador actual={i} onIr={ir} onCerrar={() => setDialogo(null)}
          preguntas={preguntas.map((x, k) => {
            const h = corregidas[x.n];
            return {
              etiqueta: k + 1, marcada: false,
              estado: !h ? 'sin contestar' : h.c.acertada ? 'acertada' : 'fallada',
              clase: !h ? '' : h.c.acertada ? 'es-bien' : 'es-mal',
            };
          })} />
      )}
      {dialogo === 'terminar' && (
        <ConfirmDialog title={`Terminar ${test.modo === 'repaso' ? 'el repaso' : 'la práctica'}`} confirmLabel="Terminar" cancelLabel="Seguir" onClose={() => setDialogo(null)} onConfirm={terminar}>
          <p>{plural(preguntas.length - n, 'pregunta sin contestar', 'preguntas sin contestar')}. No cuentan en el resultado.</p>
        </ConfirmDialog>
      )}
    </Pagina>
  );
}
