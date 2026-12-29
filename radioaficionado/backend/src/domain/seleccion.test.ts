import { describe, expect, it } from 'vitest';
import { rngDe } from '../testing/fabrica';
import { barajar, muestraPonderada, repartir, seleccionar, seleccionarRepaso } from './seleccion';
import type { Candidata } from './types';

const candidata = (id: number, tema: string, extra: Partial<Candidata> = {}): Candidata => ({
  id, tema, parte: 'tecnica', vistas: 0, fallos: 0, enRepaso: false, ultimaAt: null, ...extra,
});
/** `tamanos[i]` questions in topic i. */
const banco = (tamanos: number[], extra: (i: number) => Partial<Candidata> = () => ({})) => {
  let id = 0;
  return tamanos.flatMap((n, t) => Array.from({ length: n }, (_, i) => candidata(++id, `t${t + 1}`, extra(i))));
};
const cuentaPorTema = (cs: Candidata[]) => cs.reduce<Record<string, number>>((a, c) => ({ ...a, [c.tema]: (a[c.tema] ?? 0) + 1 }), {});

describe('barajar', () => {
  it('keeps the elements and puts each one in each place equally often', () => {
    const rng = rngDe(1);
    const cuenta = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
    const N = 8000;
    for (let k = 0; k < N; k++) {
      const r = barajar([0, 1, 2, 3], rng);
      expect([...r].sort()).toEqual([0, 1, 2, 3]);
      r.forEach((x, pos) => cuenta[x][pos]++);
    }
    for (const fila of cuenta) for (const n of fila) expect(Math.abs(n / N - 0.25)).toBeLessThan(0.02);
  });
});

describe('repartir', () => {
  const reparto = (d: number[], total: number, semilla = 3) =>
    [...repartir(new Map(d.map((n, i) => [`t${i}`, n])), total, rngDe(semilla)).values()];

  it('spreads evenly', () => expect(reparto(Array(10).fill(50), 30)).toEqual(Array(10).fill(3)));
  it('fills the gap of short topics with the others', () => {
    expect(reparto([1, 0, 50, 50], 21)).toEqual([1, 0, 10, 10]);
    expect(reparto([2, 3, 4], 9)).toEqual([2, 3, 4]);
  });
  it('gives the surplus to random topics, never more than one apart', () => {
    const veces = Array(9).fill(0);
    for (let s = 0; s < 3000; s++) {
      const r = reparto(Array(9).fill(50), 30, s);
      expect(r.reduce((a, b) => a + b)).toBe(30);
      expect(Math.max(...r) - Math.min(...r)).toBe(1);
      r.forEach((n, i) => (veces[i] += n - 3));
    }
    for (const v of veces) expect(Math.abs(v / 3000 - 3 / 9)).toBeLessThan(0.04);
  });
});

describe('muestraPonderada', () => {
  it('respects the weights', () => {
    const rng = rngDe(9);
    let a = 0;
    for (let i = 0; i < 6000; i++) if (muestraPonderada(['a', 'b'], 1, (x) => (x === 'a' ? 3 : 1), rng)[0] === 'a') a++;
    expect(a / 6000).toBeCloseTo(0.75, 1);
  });
});

describe('seleccionar', () => {
  it('never repeats a question and spreads them over the topics', () => {
    for (let s = 0; s < 300; s++) {
      const r = seleccionar(banco(Array(10).fill(12)), 30, rngDe(s));
      expect(new Set(r.map((c) => c.id)).size).toBe(30);
      expect(Object.values(cuentaPorTema(r))).toEqual(Array(10).fill(3));
    }
  });

  it('uses the whole bank when it has exactly what is needed', () => {
    const r = seleccionar(banco([1, 2, 27]), 30, rngDe(4));
    expect(new Set(r.map((c) => c.id)).size).toBe(30);
  });

  it('mixes the topics and gives different tests', () => {
    const uno = seleccionar(banco([20, 20]), 20, rngDe(1)).map((c) => c.id);
    const otro = seleccionar(banco([20, 20]), 20, rngDe(2)).map((c) => c.id);
    expect(uno).not.toEqual(otro);
    expect(uno).not.toEqual([...uno].sort((a, b) => a - b));
  });

  it.each([
    ['unseen', { vistas: 0 }],
    ['failed', { vistas: 4, fallos: 2, enRepaso: true }],
  ])('prefers %s questions over known ones, without excluding these', (_n, bueno) => {
    // 10 preferred and 10 known in one topic: 5 are picked.
    const cs = banco([20], (i) => (i < 10 ? bueno : { vistas: 3, fallos: 0 }));
    let preferidas = 0;
    let conocidas = 0;
    for (let s = 0; s < 1000; s++) {
      for (const c of seleccionar(cs, 5, rngDe(s))) c.id <= 10 ? preferidas++ : conocidas++;
    }
    expect(preferidas / 5000).toBeGreaterThan(0.75);
    expect(conocidas).toBeGreaterThan(100);
  });

  it('gives every equal question the same chance', () => {
    const veces = new Map<number, number>();
    for (let s = 0; s < 4000; s++) for (const c of seleccionar(banco([10]), 3, rngDe(s))) veces.set(c.id, (veces.get(c.id) ?? 0) + 1);
    for (const n of veces.values()) expect(Math.abs(n / 4000 - 0.3)).toBeLessThan(0.04);
  });
});

describe('seleccionarRepaso', () => {
  const dia = (d: number) => new Date(Date.UTC(2026, 0, d));
  it('takes only pending ones, the most failed first and then the oldest', () => {
    const cs = [
      candidata(1, 't1', { enRepaso: true, fallos: 1, ultimaAt: dia(1) }),
      candidata(2, 't1', { enRepaso: true, fallos: 5, ultimaAt: dia(9) }),
      candidata(3, 't2', { enRepaso: true, fallos: 1, ultimaAt: dia(5) }),
      candidata(4, 't2', { enRepaso: false, fallos: 9, ultimaAt: dia(1) }),
    ];
    const ids = (n: number) => seleccionarRepaso(cs, n, rngDe(1)).map((c) => c.id).sort();
    expect(ids(1)).toEqual([2]);
    expect(ids(2)).toEqual([1, 2]);
    expect(ids(10)).toEqual([1, 2, 3]);
  });
});
