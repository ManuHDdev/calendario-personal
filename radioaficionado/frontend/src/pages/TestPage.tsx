import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import Pagina, { Cargando, ErrorCarga } from '../components/Pagina';
import { esExamen, plural } from '../lib/formato';
import { leerPendientes, olvidarPendientes } from '../lib/useGuardado';
import * as api from '../services/api';
import type { Test } from '../types';
import Descanso from './test/Descanso';
import Examen from './test/Examen';
import Practica from './test/Practica';
import Resultado from './test/Resultado';

export interface TestCargado {
  test: Test;
  /** performance.now() when it arrived: the time left counts from here, whatever this device's clock says. */
  recibidoEn: number;
}

/** Shows whatever stage the test is in according to the server: running part, break, practice or results. */
export default function TestPage() {
  const { id = '' } = useParams();
  const [estado, setEstado] = useState<{ id: string; cargado?: TestCargado; error?: Error }>({ id });

  const [perdidas, setPerdidas] = useState(0);

  // A slow reload must not overwrite something newer (e.g. the part delivered meanwhile).
  const pedidas = useRef(0);
  const mostrada = useRef(0);

  const mostrar = useCallback((test: Test, turno: number) => {
    if (turno < mostrada.current) return;
    mostrada.current = turno;
    // Answers never confirmed whose part is already over.
    const sinConfirmar = Object.entries(leerPendientes(test.id)).filter(([n, opcion]) => {
      const q = test.preguntas.find((x) => x.n === Number(n));
      return !q || (test.terminadoAt !== null && q.elegidaId !== opcion);
    });
    if (sinConfirmar.length) setPerdidas(sinConfirmar.length);
    if (sinConfirmar.length || test.terminadoAt) olvidarPendientes(test.id);
    setEstado({ id: String(test.id), cargado: { test, recibidoEn: performance.now() } });
  }, []);
  const recibir = useCallback((test: Test) => mostrar(test, ++pedidas.current), [mostrar]);

  /** Returns the error, if any: what is on screen stays there and whoever asked decides how to tell it. */
  const recargar = useCallback(async (): Promise<Error | null> => {
    const turno = ++pedidas.current;
    try {
      mostrar(await api.obtenerTest(id), turno);
      return null;
    } catch (e) {
      setEstado((s) => ({ ...s, id, cargado: s.id === id ? s.cargado : undefined, error: e as Error }));
      return e as Error;
    }
  }, [id, mostrar]);
  useEffect(() => {
    void recargar();
  }, [recargar]);

  const cargado = estado.id === id ? estado.cargado : undefined;
  if (!cargado) {
    return (
      <Pagina titulo="Test" volver={{ a: '/', texto: 'Inicio' }}>
        {estado.error ? <ErrorCarga error={estado.error} onReintentar={recargar} /> : <Cargando />}
      </Pagina>
    );
  }
  const { test } = cargado;
  const avisoPerdidas = perdidas > 0 && (
    <p className="aviso-info" role="alert">
      No se ha podido confirmar que {plural(perdidas, 'respuesta llegara', 'respuestas llegaran')} al servidor antes de acabar el tiempo.
    </p>
  );
  if (test.terminadoAt) return <Resultado test={test} aviso={avisoPerdidas} />;
  if (!esExamen(test.modo)) return <Practica key={`${test.id}-${test.contestadas}`} test={test} onTest={recibir} onRecargar={recargar} />;
  const parte = test.partes.find((p) => p.estado === 'en_curso');
  if (!parte) return <Descanso test={test} onTest={recibir} aviso={avisoPerdidas} />;
  return <Examen key={`${test.id}-${parte.parte}`} cargado={cargado} parte={parte} onTest={recibir} onRecargar={recargar} />;
}
