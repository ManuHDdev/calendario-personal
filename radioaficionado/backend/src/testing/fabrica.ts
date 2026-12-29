import type { Rng } from '../domain/seleccion';
import { TEMAS, temaPorId } from '../domain/temario';
import type { PreguntaDatos } from '../domain/types';

/** Seeded generator (mulberry32): same seed, same sequence. */
export function rngDe(semilla: number): Rng {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function unaPregunta(extra: Partial<PreguntaDatos> = {}): PreguntaDatos {
  const tema = extra.tema ?? 't1';
  return {
    clave: null,
    parte: temaPorId(tema)!.parte,
    tema,
    enunciado: '¿Cuál es la unidad de resistencia eléctrica?',
    imagen: null,
    opciones: ['Ohmio', 'Voltio', 'Amperio', 'Vatio'],
    correcta: 0,
    explicacion: 'La resistencia se mide en ohmios.',
    fuente: 'propia',
    url: null,
    referencia: 'Orden IET/1311/2013, anexo II',
    fecha: '2026-01-15',
    estado: 'verificada',
    nota: null,
    ...extra,
  };
}

/** `n` verified questions for each topic. The right option rotates: it is always "Correcta ...". */
export function bancoGenerado(n: number, temas = TEMAS.map((t) => t.id)): PreguntaDatos[] {
  return temas.flatMap((tema) =>
    Array.from({ length: n }, (_, i) => {
      const correcta = i % 4;
      return unaPregunta({
        clave: `gen-${tema}-${i}`,
        tema,
        enunciado: `Pregunta de ejemplo ${i + 1} del tema ${tema}: ${temaPorId(tema)!.nombre}`,
        opciones: [0, 1, 2, 3].map((j) => (j === correcta ? `Correcta ${tema}.${i}` : `Incorrecta ${tema}.${i}.${j}`)),
        correcta,
        explicacion: `La correcta es la que empieza por "Correcta" (${tema}.${i}).`,
      });
    }),
  );
}
