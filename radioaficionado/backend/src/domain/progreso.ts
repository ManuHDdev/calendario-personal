import { LISTO, PARTES, RACHA_PARA_RETIRAR, type Parte } from './temario';
import type { Progreso } from './types';

export const PROGRESO_VACIO: Progreso = { vistas: 0, aciertos: 0, fallos: 0, racha: 0, enRepaso: false, ultimaAt: null };

/** A failure sends the question to the review; three right answers in a row take it out. */
export function aplicarResultado(p: Progreso, acertada: boolean, ahora: Date): Progreso {
  const racha = acertada ? p.racha + 1 : 0;
  return {
    vistas: p.vistas + 1,
    aciertos: p.aciertos + (acertada ? 1 : 0),
    fallos: p.fallos + (acertada ? 0 : 1),
    racha,
    enRepaso: acertada ? p.enRepaso && racha < RACHA_PARA_RETIRAR : true,
    ultimaAt: ahora,
  };
}

export type AciertosPorParte = Record<Parte, number>;

/** `simulacros`: complete mocks, newest first. */
export function evaluarListo(simulacros: readonly AciertosPorParte[]) {
  const ultimos = simulacros.slice(0, LISTO.simulacros);
  const cumplen = ultimos.filter((s) => PARTES.every((p) => s[p] >= LISTO.aciertos)).length;
  return { listo: cumplen === LISTO.simulacros, cumplen, necesarios: LISTO.simulacros, aciertos: LISTO.aciertos };
}
