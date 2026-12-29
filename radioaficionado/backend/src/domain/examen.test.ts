import { describe, expect, it } from 'vitest';
import { caducar, entregarParte, iniciarParte, parteDeExamen, responder, resultadosNuevos, terminar } from './examen';
import type { Parte } from './temario';
import type { Modo, Test } from './types';

const T0 = new Date('2026-12-29T10:00:00Z');
const min = (m: number) => new Date(T0.getTime() + m * 60_000);
// Question n has the options n*10+1..4 and the right one is n*10+3.
const buena = (n: number) => n * 10 + 3;
const mala = (n: number) => n * 10 + 1;

function nuevo(modo: Modo, partes: Parte[], porParte = 30): Test {
  const examen = modo === 'simulacro' || modo === 'parte';
  return {
    id: 1, usuario: 'u', modo, creadoAt: T0, terminadoAt: null,
    partes: partes.map((p, i) =>
      examen ? parteDeExamen(p, i + 1, i === 0 ? T0 : null) : { ...parteDeExamen(p, i + 1, T0), limiteAt: null, total: porParte }),
    preguntas: partes.flatMap((parte, i) =>
      Array.from({ length: porParte }, (_, j) => {
        const orden = i * porParte + j + 1;
        return {
          parte, orden, preguntaId: 1000 + orden, tema: 'x', correctaId: buena(orden), opcionIds: [1, 2, 3, 4].map((k) => orden * 10 + k),
          elegidaId: null, acertada: null, respondidaAt: null,
        };
      })),
  };
}
const contestar = (t: Test, desde: number, bien: number, mal = 0, ahora = min(1)) => {
  for (let n = desde; n < desde + bien + mal; n++) t = responder(t, n, n < desde + bien ? buena(n) : mala(n), ahora);
  return t;
};

describe('correction', () => {
  it('counts by option id; blanks are not correct', () => {
    const t = terminar(contestar(nuevo('parte', ['tecnica']), 1, 14, 6), min(9));
    expect(t.partes[0]).toMatchObject({ aciertos: 14, total: 30, entregadaAt: min(9) });
    expect(t.preguntas.filter((q) => q.acertada === false)).toHaveLength(16);
    expect(t.terminadoAt).toEqual(min(9));
  });
  it('an answer can be changed or cleared until the delivery', () => {
    let t = responder(nuevo('parte', ['tecnica']), 1, mala(1), min(1));
    t = responder(t, 1, buena(1), min(2));
    t = responder(t, 2, buena(2), min(2));
    t = responder(t, 2, null, min(3));
    expect(t.preguntas[1]).toMatchObject({ elegidaId: null, respondidaAt: null, acertada: null });
    t = entregarParte(t, 'tecnica', min(4));
    expect(t.partes[0].aciertos).toBe(1);
    expect(() => responder(t, 3, buena(3), min(5))).toThrow(/entregada/);
  });
  it('rejects options of another question and unknown questions', () => {
    const t = nuevo('parte', ['tecnica']);
    expect(() => responder(t, 1, buena(2), min(1))).toThrow(/no es de esta pregunta/);
    expect(() => responder(t, 31, buena(31), min(1))).toThrow(/no tiene esa pregunta/);
  });
});

describe('timer', () => {
  it('delivers the part by itself, with the time at which it ran out', () => {
    const t = contestar(nuevo('simulacro', ['tecnica', 'normativa']), 1, 5);
    expect(caducar(t, new Date(min(45).getTime() - 1))).toBe(t);
    const c = caducar(t, min(300));
    expect(c.partes[0]).toMatchObject({ entregadaAt: min(45), aciertos: 5 });
    expect(c.partes[1]).toMatchObject({ iniciadaAt: null, entregadaAt: null });
    expect(c.terminadoAt).toBeNull();
    expect(caducar(c, min(400))).toBe(c);
  });
  it('gives the second part its own 45 minutes, from when it starts', () => {
    let t = nuevo('simulacro', ['tecnica', 'normativa']);
    expect(() => iniciarParte(t, 'normativa', min(1))).toThrow(/parte anterior/);
    expect(() => responder(t, 31, buena(31), min(1))).toThrow(/no ha empezado/);
    t = iniciarParte(entregarParte(t, 'tecnica', min(10)), 'normativa', min(60));
    expect(t.partes[1]).toMatchObject({ iniciadaAt: min(60), limiteAt: min(105) });
    expect(iniciarParte(t, 'normativa', min(70))).toBe(t); // a second click does not reset it
    expect(caducar(t, min(105)).terminadoAt).toEqual(min(105));
  });
  it('delivering twice keeps the first delivery', () => {
    const t = entregarParte(nuevo('simulacro', ['tecnica', 'normativa']), 'tecnica', min(10));
    expect(entregarParte(t, 'tecnica', min(11))).toBe(t);
    expect(() => entregarParte(t, 'normativa', min(11))).toThrow(/no ha empezado/);
  });
  it('ending now delivers everything, the part never started with 0', () => {
    const t = terminar(contestar(nuevo('simulacro', ['tecnica', 'normativa']), 1, 20), min(20));
    expect(t.partes.map((p) => [p.aciertos, p.total])).toEqual([[20, 30], [0, 30]]);
    expect(t.terminadoAt).toEqual(min(20));
    expect(terminar(t, min(30))).toBe(t);
  });
});

describe('practice', () => {
  it('locks each answer, forgives a repeated request and ends with the last one', () => {
    let t = responder(nuevo('practica', ['tecnica'], 3), 1, mala(1), min(1));
    expect(t.preguntas[0].acertada).toBe(false);
    expect(responder(t, 1, mala(1), min(2))).toBe(t);
    expect(() => responder(t, 1, buena(1), min(2))).toThrow(/Ya has respondido/);
    expect(() => responder(t, 2, null, min(2))).toThrow(/Elige/);
    t = contestar(t, 2, 2);
    expect(t.terminadoAt).toEqual(min(1));
    expect(t.partes[0]).toMatchObject({ aciertos: 2, total: 3 });
    expect(responder(t, 3, buena(3), min(9))).toBe(t);
  });
  it('closed early only counts what was answered', () => {
    const t = terminar(contestar(nuevo('practica', ['tecnica'], 10), 1, 2, 1), min(5));
    expect(t.partes[0]).toMatchObject({ aciertos: 2, total: 3 });
    expect(t.preguntas[5].acertada).toBeNull();
  });
});

describe('results for the progress', () => {
  it('an exam gives nothing until it is over; blanks are failures', () => {
    const t0 = contestar(nuevo('simulacro', ['tecnica', 'normativa']), 1, 3);
    const t1 = entregarParte(t0, 'tecnica', min(5));
    expect(resultadosNuevos(t0, t1)).toEqual([]);
    const t2 = iniciarParte(t1, 'normativa', min(6));
    const t3 = entregarParte(t2, 'normativa', min(7));
    const r = resultadosNuevos(t2, t3);
    expect(r).toHaveLength(60);
    expect(r.filter((x) => x.acertada)).toHaveLength(3);
    expect(resultadosNuevos(t3, t3)).toEqual([]);
  });
  it('a part that never started showed nothing, so it is not a failure', () => {
    const t = nuevo('simulacro', ['tecnica', 'normativa']);
    expect(resultadosNuevos(t, terminar(t, min(1)))).toHaveLength(30);
  });
  it('a practice gives them one by one and nothing when closed', () => {
    const t0 = nuevo('practica', ['tecnica'], 3);
    const t1 = responder(t0, 2, buena(2), min(1));
    expect(resultadosNuevos(t0, t1)).toEqual([{ preguntaId: 1002, acertada: true }]);
    expect(resultadosNuevos(t1, terminar(t1, min(2)))).toEqual([]);
  });
});
