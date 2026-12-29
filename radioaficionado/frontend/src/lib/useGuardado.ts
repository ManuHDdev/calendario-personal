import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, responder } from '../services/api';
import { borrar, guardar, leer } from './almacen';

type Pendientes = Record<number, number | null>;
const REINTENTO_MS = 4000;
/** The server refused it for good; repeating it is useless. */
const definitivo = (e: unknown) => e instanceof ApiError && e.status >= 400 && e.status < 500 && ![401, 408, 429].includes(e.status);
const clave = (testId: number) => `radioaficionado:pendientes:${testId}`;

/** Answers that could not be sent before the page was closed. */
export const leerPendientes = (testId: number) => leer<Pendientes>(clave(testId), {});
export const olvidarPendientes = (testId: number) => borrar(clave(testId));

/**
 * Sends the answers of an exam in the background. The last choice of each question wins, failures are retried on
 * their own and kept in localStorage, so an answer is never lost without the user knowing.
 */
export function useGuardado(testId: number, onRechazada: () => void) {
  const pendientes = useRef<Pendientes>({});
  const enviando = useRef<Promise<void> | null>(null);
  const [estado, setEstado] = useState<{ sinGuardar: number; error: string }>({ sinGuardar: 0, error: '' });
  const rechazadaRef = useRef(onRechazada);
  rechazadaRef.current = onRechazada;
  const montado = useRef(true);

  const publicar = useCallback((error: string) => {
    const n = Object.keys(pendientes.current).length;
    if (n) guardar(clave(testId), pendientes.current);
    else borrar(clave(testId));
    if (montado.current) setEstado({ sinGuardar: n, error: n ? error : '' });
  }, [testId]);

  /** Sends everything pending, one by one. Stops at the first failure. */
  const enviar = useCallback((): Promise<void> => {
    if (enviando.current) return enviando.current;
    const tarea = (async () => {
      for (;;) {
        const [n] = Object.keys(pendientes.current).map(Number);
        if (n === undefined) return;
        const opcion = pendientes.current[n];
        try {
          await responder(testId, n, opcion);
        } catch (e) {
          if (definitivo(e)) {
            // Kept in localStorage: TestPage tells the user which ones did not arrive in time.
            pendientes.current = {};
            if (montado.current) setEstado({ sinGuardar: 0, error: '' });
            rechazadaRef.current();
            return;
          }
          publicar(e instanceof Error ? e.message : 'No se ha podido guardar');
          return;
        }
        // Unless it was changed again meanwhile.
        if (pendientes.current[n] === opcion) delete pendientes.current[n];
        publicar('');
      }
    })().finally(() => {
      enviando.current = null;
    });
    enviando.current = tarea;
    return tarea;
  }, [publicar, testId]);

  const anotar = useCallback((nuevas: Pendientes) => {
    Object.assign(pendientes.current, nuevas);
    publicar('');
    void enviar();
  }, [enviar, publicar]);

  /** Before delivering: true when nothing is left to send. */
  const vaciar = useCallback(async () => {
    await enviando.current;
    await enviar();
    return Object.keys(pendientes.current).length === 0;
  }, [enviar]);

  const fallando = estado.error !== '';
  useEffect(() => {
    if (!fallando) return;
    const id = setInterval(() => void enviar(), REINTENTO_MS);
    const alVolver = () => void enviar();
    window.addEventListener('online', alVolver);
    return () => {
      clearInterval(id);
      window.removeEventListener('online', alVolver);
    };
  }, [fallando, enviar]);

  const hayPendientes = estado.sinGuardar > 0;
  useEffect(() => {
    if (!hayPendientes) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [hayPendientes]);

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  return { ...estado, anotar, vaciar, reintentar: enviar };
}
