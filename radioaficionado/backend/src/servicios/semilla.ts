import type { RadioaficionadoRepository } from '../db/repository';
import datos from '../data/preguntas.json';
import { validarPregunta } from '../domain/validacion';
import type { PreguntaDatos } from '../domain/types';

/** Question bank shipped with the code (same format as the JSON export). data/preguntas.test.ts checks it. */
export function leerSemilla(archivo: unknown = datos): PreguntaDatos[] {
  const { preguntas } = archivo as { preguntas: { clave?: string }[] };
  return preguntas.map((p, i) => {
    const r = validarPregunta(p, '');
    if ('errores' in r) throw new Error(`preguntas.json, pregunta ${i + 1} (${p.clave ?? 'sin clave'}): ${r.errores.join('. ')}`);
    if (!r.pregunta.clave) throw new Error(`preguntas.json, pregunta ${i + 1}: falta la clave`);
    return r.pregunta;
  });
}

/** Only the first time, with an empty bank: from then on the database is the truth, not the file. */
export const sembrar = (repo: RadioaficionadoRepository, preguntas = leerSemilla()) => repo.sembrar(preguntas);
