import { HttpError } from '../errors';
import { EXAMEN, type Parte } from './temario';
import type { Modo, Test, TestParte, TestPregunta } from './types';

// Rules of a test as pure functions: they take a test and return the next one. `ahora` is always server time.

export const DURACION_PARTE_MS = EXAMEN.minutosPorParte * 60_000;
/** Timed modes, corrected only when every part has been delivered. */
export const esExamen = (modo: Modo) => modo === 'simulacro' || modo === 'parte';

export type EstadoParte = 'pendiente' | 'en_curso' | 'entregada';
export const estadoParte = (p: TestParte): EstadoParte =>
  p.entregadaAt ? 'entregada' : p.iniciadaAt ? 'en_curso' : 'pendiente';

export function parteDeExamen(parte: Parte, orden: number, inicio: Date | null): TestParte {
  return {
    parte,
    orden,
    iniciadaAt: inicio,
    limiteAt: inicio && new Date(inicio.getTime() + DURACION_PARTE_MS),
    entregadaAt: null,
    aciertos: null,
    total: EXAMEN.preguntasPorParte,
  };
}

const buscarParte = (t: Test, parte: Parte): TestParte => {
  const p = t.partes.find((x) => x.parte === parte);
  if (!p) throw new HttpError(404, 'NotFound', 'El test no tiene esa parte');
  return p;
};

/** Delivers one part: blanks are not correct. Practice only counts what was answered. */
function entregar(t: Test, parte: Parte, cuando: Date): Test {
  const examen = esExamen(t.modo);
  const preguntas = t.preguntas.map((q): TestPregunta =>
    q.parte === parte && examen ? { ...q, acertada: q.elegidaId === q.correctaId } : q,
  );
  const suyas = preguntas.filter((q) => q.parte === parte && (examen || q.elegidaId !== null));
  const partes = t.partes.map((p) =>
    p.parte === parte
      ? { ...p, entregadaAt: cuando, aciertos: suyas.filter((q) => q.acertada).length, total: suyas.length }
      : p,
  );
  const terminadoAt = partes.every((p) => p.entregadaAt) ? cuando : null;
  return { ...t, preguntas, partes, terminadoAt };
}

/** Delivers the parts whose time is over, at the moment it ran out. */
export function caducar(t: Test, ahora: Date): Test {
  return t.partes
    .filter((p) => p.limiteAt && !p.entregadaAt && p.limiteAt <= ahora)
    .reduce((acc, p) => entregar(acc, p.parte, p.limiteAt!), t);
}

export function iniciarParte(t: Test, parte: Parte, ahora: Date): Test {
  const p = buscarParte(t, parte);
  if (p.iniciadaAt || p.entregadaAt) return t;
  if (t.partes.some((x) => x.orden < p.orden && !x.entregadaAt)) {
    throw new HttpError(409, 'ParteAnteriorSinEntregar', 'Entrega antes la parte anterior');
  }
  const iniciada = { ...parteDeExamen(parte, p.orden, ahora), total: p.total };
  return { ...t, partes: t.partes.map((x) => (x === p ? iniciada : x)) };
}

export function entregarParte(t: Test, parte: Parte, ahora: Date): Test {
  const p = buscarParte(t, parte);
  if (p.entregadaAt) return t;
  if (!p.iniciadaAt) throw new HttpError(409, 'ParteNoIniciada', 'Esa parte aún no ha empezado');
  return entregar(t, parte, ahora);
}

/** Ends the test now: whatever is left is delivered as it is, even a part that never started. */
export function terminar(t: Test, ahora: Date): Test {
  return t.partes.filter((p) => !p.entregadaAt).reduce((acc, p) => entregar(acc, p.parte, ahora), t);
}

export function responder(t: Test, orden: number, opcionId: number | null, ahora: Date): Test {
  const q = t.preguntas.find((x) => x.orden === orden);
  if (!q) throw new HttpError(404, 'NotFound', 'El test no tiene esa pregunta');
  if (opcionId !== null && !q.opcionIds.includes(opcionId)) {
    throw new HttpError(400, 'OpcionNoValida', 'Esa opción no es de esta pregunta');
  }
  const p = buscarParte(t, q.parte);
  const examen = esExamen(t.modo);
  // A repeated request (lost response) gets the same correction again.
  if (!examen && q.elegidaId !== null && q.elegidaId === opcionId) return t;
  if (p.entregadaAt) throw new HttpError(409, 'ParteEntregada', 'Esta parte ya está entregada: no admite más respuestas');
  if (!p.iniciadaAt) throw new HttpError(409, 'ParteNoIniciada', 'Esa parte aún no ha empezado');
  if (!examen) {
    if (q.elegidaId !== null) throw new HttpError(409, 'YaRespondida', 'Ya has respondido a esta pregunta');
    if (opcionId === null) throw new HttpError(400, 'OpcionNoValida', 'Elige una opción');
  }
  const nueva: TestPregunta = {
    ...q,
    elegidaId: opcionId,
    acertada: examen ? null : opcionId === q.correctaId,
    respondidaAt: opcionId === null ? null : ahora,
  };
  const siguiente = { ...t, preguntas: t.preguntas.map((x) => (x === q ? nueva : x)) };
  const acabada = !examen && siguiente.preguntas.every((x) => x.elegidaId !== null);
  return acabada ? terminar(siguiente, ahora) : siguiente;
}

/**
 * Results that become known between two states of a test, to update the user's progress. An exam gives them all
 * at the end (before that, the progress itself would reveal failures). A part that never started showed no
 * question, so it does not count as failures.
 */
export function resultadosNuevos(antes: Test, despues: Test): { preguntaId: number; acertada: boolean }[] {
  if (esExamen(despues.modo)) {
    if (antes.terminadoAt || !despues.terminadoAt) return [];
    const vistas = new Set(despues.partes.filter((p) => p.iniciadaAt).map((p) => p.parte));
    return despues.preguntas
      .filter((q) => vistas.has(q.parte))
      .map((q) => ({ preguntaId: q.preguntaId, acertada: q.acertada === true }));
  }
  const previas = new Map(antes.preguntas.map((q) => [q.orden, q.acertada]));
  return despues.preguntas
    .filter((q) => q.acertada !== null && previas.get(q.orden) === null)
    .map((q) => ({ preguntaId: q.preguntaId, acertada: q.acertada! }));
}

/** Only for exam parts, which always have 30 questions. */
export const aprobada = (aciertos: number) => aciertos >= EXAMEN.aciertosParaAprobar;
