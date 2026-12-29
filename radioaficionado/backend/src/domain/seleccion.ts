import type { Candidata } from './types';

/** Random number in [0, 1). Injected so tests can seed it. */
export type Rng = () => number;

export function barajar<T>(items: readonly T[], rng: Rng): T[] {
  const r = [...items];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

/**
 * How many questions each topic gives: evenly, limited by what each one has (water-filling). Leftovers that do
 * not reach every topic go to random ones. The caller checks that there are enough in total.
 */
export function repartir(disponibles: ReadonlyMap<string, number>, total: number, rng: Rng): Map<string, number> {
  const cupo = new Map([...disponibles.keys()].map((t) => [t, 0]));
  let faltan = total;
  while (faltan > 0) {
    const libres = [...disponibles].filter(([t, n]) => cupo.get(t)! < n).map(([t]) => t);
    if (libres.length === 0) break;
    const ronda = libres.length <= faltan ? libres : barajar(libres, rng).slice(0, faltan);
    for (const t of ronda) cupo.set(t, cupo.get(t)! + 1);
    faltan -= ronda.length;
  }
  return cupo;
}

/** Unseen and failed questions come up several times more often than the ones already known. */
export const peso = (c: Pick<Candidata, 'vistas' | 'enRepaso'>) => (c.vistas === 0 || c.enRepaso ? 6 : 1);

/** Weighted sample without replacement (Efraimidis–Spirakis): the k highest rng^(1/weight). */
export function muestraPonderada<T>(items: readonly T[], k: number, pesoDe: (x: T) => number, rng: Rng): T[] {
  return items
    .map((x) => ({ x, clave: Math.log(1 - rng()) / pesoDe(x) }))
    .sort((a, b) => b.clave - a.clave)
    .slice(0, k)
    .map((e) => e.x);
}

/** Picks `total` different questions spread over their topics, in random order. */
export function seleccionar(candidatas: readonly Candidata[], total: number, rng: Rng): Candidata[] {
  const porTema = new Map<string, Candidata[]>();
  for (const c of candidatas) porTema.set(c.tema, [...(porTema.get(c.tema) ?? []), c]);
  const cupos = repartir(new Map([...porTema].map(([t, cs]) => [t, cs.length])), total, rng);
  return barajar([...porTema].flatMap(([t, cs]) => muestraPonderada(cs, cupos.get(t)!, peso, rng)), rng);
}

/** Review: most failed first, then the ones not seen for longest; shown in random order. */
export function seleccionarRepaso(candidatas: readonly Candidata[], total: number, rng: Rng): Candidata[] {
  const antiguedad = (c: Candidata) => c.ultimaAt?.getTime() ?? 0;
  const orden = candidatas
    .filter((c) => c.enRepaso)
    .sort((a, b) => b.fallos - a.fallos || antiguedad(a) - antiguedad(b) || a.id - b.id);
  return barajar(orden.slice(0, total), rng);
}
