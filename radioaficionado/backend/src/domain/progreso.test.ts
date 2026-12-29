import { describe, expect, it } from 'vitest';
import { aplicarResultado, evaluarListo, PROGRESO_VACIO } from './progreso';

const AHORA = new Date('2026-12-29T10:00:00Z');
const tras = (...r: boolean[]) => r.reduce((p, ok) => aplicarResultado(p, ok, AHORA), PROGRESO_VACIO);

describe('review streak', () => {
  it('a failure enters the review and three right answers in a row leave it', () => {
    expect(tras(false)).toMatchObject({ enRepaso: true, racha: 0, fallos: 1, vistas: 1, ultimaAt: AHORA });
    expect(tras(false, true, true)).toMatchObject({ enRepaso: true, racha: 2 });
    expect(tras(false, true, true, true)).toMatchObject({ enRepaso: false, racha: 3, vistas: 4, aciertos: 3, fallos: 1 });
  });
  it('another failure restarts the count', () => {
    expect(tras(false, true, true, false, true, true)).toMatchObject({ enRepaso: true, racha: 2 });
    expect(tras(false, true, true, true, false)).toMatchObject({ enRepaso: true, racha: 0 });
  });
  it('a question never failed does not enter', () => expect(tras(true)).toMatchObject({ enRepaso: false, racha: 1 }));
});

describe('ready to book the exam', () => {
  const s = (tecnica: number, normativa: number) => ({ tecnica, normativa });
  it('needs the last five mocks with 25 or more in both parts', () => {
    expect(evaluarListo(Array(5).fill(s(25, 25)))).toMatchObject({ listo: true, cumplen: 5 });
    expect(evaluarListo(Array(4).fill(s(30, 30)))).toMatchObject({ listo: false, cumplen: 4 });
    expect(evaluarListo([s(30, 24), ...Array(4).fill(s(30, 30))])).toMatchObject({ listo: false, cumplen: 4 });
    expect(evaluarListo([])).toMatchObject({ listo: false, cumplen: 0, necesarios: 5 });
  });
  it('ignores anything older than the last five', () => {
    expect(evaluarListo([...Array(5).fill(s(26, 27)), s(3, 3)]).listo).toBe(true);
    expect(evaluarListo([s(3, 3), ...Array(9).fill(s(30, 30))]).listo).toBe(false);
  });
});
