import type { Correccion, Pregunta, PreguntaTest, Progreso, Resumen, Temario, Test } from '../types';

export const AHORA = Date.parse('2026-12-29T10:00:00Z');

export const temario = (n: { t1?: number; n1?: number } = {}): Temario => ({
  examen: { preguntasPorParte: 30, minutosPorParte: 45, aciertosParaAprobar: 15 },
  partes: [
    { id: 'tecnica', nombre: 'Electricidad y radioelectricidad', temas: [{ id: 't1', nombre: 'Teoría', verificadas: n.t1 ?? 40 }, { id: 't2', nombre: 'Componentes', verificadas: 0 }] },
    { id: 'normativa', nombre: 'Normativa', temas: [{ id: 'n1', nombre: 'Código Q', verificadas: n.n1 ?? 35 }] },
  ],
});
export const progreso = (p: Partial<Progreso> = {}): Progreso => ({
  listo: { listo: false, cumplen: 2, necesarios: 5, aciertos: 25 },
  partes: [{ id: 'tecnica', nombre: 'Electricidad y radioelectricidad', corregidas: 60, aciertos: 45 }, { id: 'normativa', nombre: 'Normativa', corregidas: 0, aciertos: 0 }],
  temas: [{ id: 't1', parte: 'tecnica', nombre: 'Teoría', corregidas: 60, aciertos: 45 }],
  simulacros: [],
  repaso: { tecnica: 3, normativa: 1 },
  ...p,
});
export const pregunta = (n: number, p: Partial<PreguntaTest> = {}): PreguntaTest => ({
  n, parte: 'tecnica', tema: 't1', preguntaId: 100 + n, enunciado: `Enunciado ${n}`, imagen: null, elegidaId: null,
  opciones: [1, 2, 3, 4].map((i) => ({ id: n * 10 + i, texto: `Opción ${n}.${i}` })),
  ...p,
});
export const correccion = (n: number, acertada: boolean): Correccion => ({
  correctaId: n * 10 + 1, acertada, explicacion: `Porque sí ${n}`, fuente: 'propia', url: 'https://www.boe.es/', referencia: 'Art. 5',
});
/** A complete mock with its first part running. */
export const examen = (restanteMs: number, p: Partial<Test> = {}): Test => ({
  id: 7, modo: 'simulacro', creadoAt: new Date(AHORA).toISOString(), terminadoAt: null, contestadas: 0, ahora: new Date(AHORA).toISOString(),
  partes: [
    { parte: 'tecnica', nombre: 'Electricidad y radioelectricidad', orden: 1, estado: 'en_curso', limiteAt: new Date(AHORA + restanteMs).toISOString(), restanteMs, entregadaAt: null, total: 3 },
    { parte: 'normativa', nombre: 'Normativa', orden: 2, estado: 'pendiente', limiteAt: null, restanteMs: null, entregadaAt: null, total: 3 },
  ],
  preguntas: [pregunta(1), pregunta(2), pregunta(3)],
  ...p,
});
export const descanso = (): Test => {
  const t = examen(0, { preguntas: [] });
  t.partes[0] = { ...t.partes[0], estado: 'entregada', limiteAt: null, restanteMs: null };
  return t;
};
export const practica = (p: Partial<Test> = {}): Test => ({
  ...examen(0), modo: 'practica', preguntas: [pregunta(1), pregunta(2)],
  partes: [{ parte: 'tecnica', nombre: 'Electricidad y radioelectricidad', orden: 1, estado: 'en_curso', limiteAt: null, restanteMs: null, entregadaAt: null, total: 2 }],
  ...p,
});
export const terminado = (): Test => {
  const t = examen(0);
  return {
    ...t, terminadoAt: new Date(AHORA).toISOString(), aprobado: false, contestadas: 2,
    partes: [{ ...t.partes[0], estado: 'entregada', aciertos: 20, aprobada: true, total: 30 }, { ...t.partes[1], estado: 'entregada', aciertos: 14, aprobada: false, total: 30 }],
    preguntas: [
      pregunta(1, { elegidaId: 11, correccion: correccion(1, true) }),
      pregunta(2, { elegidaId: 23, correccion: { ...correccion(2, false), url: 'javascript:alert(1)' } }),
      pregunta(3, { correccion: correccion(3, false) }),
    ],
  };
};
const estados = { borrador: 1, verificada: 5, dudosa: 1, retirada: 0 };
export const resumen = (): Resumen => ({
  total: 7, estados, reportesAbiertos: 1,
  partes: [{ id: 'tecnica', nombre: 'Electricidad y radioelectricidad', total: 7, estados }, { id: 'normativa', nombre: 'Normativa', total: 0, estados }],
  temas: [{ id: 't1', parte: 'tecnica', nombre: 'Teoría', total: 7, estados }, { id: 'n1', parte: 'normativa', nombre: 'Código Q', total: 0, estados }],
  fuentes: [{ fuente: 'propia', total: 7, estados }],
});
export const preguntaBanco = (p: Partial<Pregunta> = {}): Pregunta => ({
  id: 5, clave: null, parte: 'tecnica', tema: 't1', enunciado: 'Una dudosa', imagen: null, explicacion: 'x', fuente: 'propia', url: null, referencia: null,
  fecha: '2026-12-01', estado: 'dudosa', nota: 'Hay dos fuentes distintas', correctaId: 51, opciones: [1, 2, 3, 4].map((i) => ({ id: 50 + i, texto: `O${i}` })), ...p,
});
