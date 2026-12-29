import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Loads data for a page. `clave` identifies what is shown: when it changes, old data is dropped. `recargar`
 * refreshes in place, keeping what is on screen. Only the newest request may update the state.
 */
export function useCarga<T>(clave: string, cargar: () => Promise<T>) {
  const [estado, setEstado] = useState<{ clave: string; datos?: T; error?: Error }>({ clave });
  const cargarRef = useRef(cargar);
  cargarRef.current = cargar;
  const turno = useRef(0);

  const recargar = useCallback(async () => {
    const mio = ++turno.current;
    setEstado((e) => (e.clave === clave ? { ...e, error: undefined } : { clave }));
    try {
      const datos = await cargarRef.current();
      if (mio === turno.current) setEstado({ clave, datos });
    } catch (err) {
      const error = err instanceof Error ? err : new Error('No se ha podido cargar');
      if (mio === turno.current) setEstado((e) => ({ clave, datos: e.clave === clave ? e.datos : undefined, error }));
    }
  }, [clave]);

  useEffect(() => {
    void recargar();
    return () => {
      turno.current++;
    };
  }, [recargar]);

  const vigente = estado.clave === clave;
  return { datos: vigente ? estado.datos : undefined, error: vigente ? estado.error : undefined, recargar };
}
