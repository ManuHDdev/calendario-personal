import { useEffect, useRef, useState } from 'react';

/**
 * Counts down from the time left that the server gave (`restanteMs`, received at `recibidoEn`). It uses
 * performance.now(), so changing the clock of the device has no effect. It only displays: the server decides when
 * the time is over. `onFin` runs once per server answer.
 */
export function useCuentaAtras(restanteMs: number | null, recibidoEn: number, onFin: () => void): number | null {
  const calcular = () => (restanteMs === null ? null : Math.max(0, restanteMs - (performance.now() - recibidoEn)));
  const [restante, setRestante] = useState(calcular);
  const finRef = useRef(onFin);
  finRef.current = onFin;

  useEffect(() => {
    if (restanteMs === null) {
      setRestante(null);
      return;
    }
    let id = 0;
    const tic = () => {
      const ms = calcular()!;
      setRestante(ms);
      if (ms <= 0) {
        clearInterval(id);
        finRef.current();
      }
    };
    id = window.setInterval(tic, 500);
    tic();
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restanteMs, recibidoEn]);

  return restante;
}
