import { describe, expect, it } from 'vitest';
import { calcularEstado, ultimoDe } from './estado';
import { diasEntre, esFechaValida, hoyMadrid, sumarMeses } from './fechas';
import { claveMatricula, esMatriculaValida, normalizarMatricula } from './matricula';
import { PIEZAS_POR_DEFECTO } from './piezasPorDefecto';

describe('fechas', () => {
  it.each([
    ['2026-01-31', 1, '2026-02-28'],
    ['2024-01-31', 1, '2024-02-29'],
    ['2024-02-29', 12, '2025-02-28'],
    ['2026-08-31', 6, '2027-02-28'],
    ['2026-12-15', 1, '2027-01-15'],
    ['2026-03-31', 3, '2026-06-30'],
  ])('%s + %i months = %s', (fecha, meses, esperado) => expect(sumarMeses(fecha, meses)).toBe(esperado));

  it('rejects impossible or malformed dates', () => {
    for (const f of ['2026-02-29', '2026-13-01', '2026-00-10', '26-01-01', '2026-1-1', '2026-01-01T00:00:00Z', '', '0001-01-01']) {
      expect(esFechaValida(f), f).toBe(false);
    }
    expect(esFechaValida('2024-02-29')).toBe(true);
  });

  it('uses the Madrid day, not the UTC one', () => {
    expect(hoyMadrid(new Date('2026-07-01T22:30:00Z'))).toBe('2026-07-02');
    expect(hoyMadrid(new Date('2026-12-31T22:59:00Z'))).toBe('2026-12-31');
    expect(hoyMadrid(new Date('2026-12-31T23:01:00Z'))).toBe('2027-01-01');
  });

  it('counts days across daylight-saving changes', () => {
    expect(diasEntre('2026-03-28', '2026-03-30')).toBe(2);
    expect(diasEntre('2026-03-30', '2026-03-28')).toBe(-2);
  });
});

describe('calcularEstado', () => {
  const base = {
    ultimoCambio: { fecha: '2026-01-31', kilometros: 100_000 },
    intervaloKm: null as number | null,
    intervaloMeses: null as number | null,
    kmActual: 100_000 as number | null,
    hoy: '2026-02-01',
  };
  const estado = (x: Partial<typeof base> | { ultimoCambio: null }) => calcularEstado({ ...base, ...x }).estado;

  it('needs a change and a reminder', () => {
    expect(estado({ ultimoCambio: null, intervaloKm: 1 } as never)).toBe('sin_datos');
    expect(estado({})).toBe('sin_intervalo');
  });

  it('by time: 30 days of notice, overdue the day after', () => {
    const t = { intervaloMeses: 6 }; // due 2026-07-31
    expect(calcularEstado({ ...base, ...t }).proximaFecha).toBe('2026-07-31');
    expect(estado({ ...t, hoy: '2026-06-30' })).toBe('al_dia');
    expect(estado({ ...t, hoy: '2026-07-01' })).toBe('pronto');
    expect(estado({ ...t, hoy: '2026-07-31' })).toBe('pronto');
    expect(estado({ ...t, hoy: '2026-08-01' })).toBe('vencido');
  });

  it('by distance: 1000 km of notice, overdue on reaching it', () => {
    const k = { intervaloKm: 15_000 };
    expect(estado({ ...k, kmActual: 113_999 })).toBe('al_dia');
    expect(estado({ ...k, kmActual: 114_000 })).toBe('pronto');
    expect(estado({ ...k, kmActual: 114_999 })).toBe('pronto');
    expect(estado({ ...k, kmActual: 115_000 })).toBe('vencido');
  });

  it('short reminders: notice is at most 20% of the interval', () => {
    const k = { intervaloKm: 1000 };
    expect(estado(k)).toBe('al_dia');
    expect(estado({ ...k, kmActual: 100_799 })).toBe('al_dia');
    expect(estado({ ...k, kmActual: 100_800 })).toBe('pronto');
    const t = { intervaloMeses: 1 }; // due 2026-02-28, 28 days
    expect(estado({ ...t, hoy: '2026-01-31' })).toBe('al_dia');
    expect(estado({ ...t, hoy: '2026-02-22' })).toBe('al_dia');
    expect(estado({ ...t, hoy: '2026-02-23' })).toBe('pronto');
  });

  it('the most urgent criterion wins', () => {
    expect(estado({ intervaloKm: 15_000, intervaloMeses: 120, kmActual: 120_000 })).toBe('vencido');
    expect(estado({ intervaloKm: 15_000, intervaloMeses: 1, hoy: '2026-06-01' })).toBe('vencido');
  });

  it('missing km: falls back to time, or has no data when km is the only reminder', () => {
    const sinKm = { ultimoCambio: { fecha: '2026-01-31', kilometros: null as unknown as number }, intervaloKm: 10_000 };
    expect(estado(sinKm)).toBe('sin_datos');
    expect(estado({ ...sinKm, intervaloMeses: 12 })).toBe('al_dia');
    expect(estado({ intervaloKm: 10_000, kmActual: null })).toBe('sin_datos');
  });
});

it('ultimoDe: greatest date, then newest id', () => {
  const c = (id: number, fecha: string) => ({ id, fecha });
  expect(ultimoDe([])).toBeNull();
  expect(ultimoDe([c(9, '2025-01-01'), c(2, '2026-01-01'), c(3, '2026-01-01')])?.id).toBe(3);
});

describe('matrícula', () => {
  it.each([
    [' 1234bcd ', '1234 BCD'],
    ['1234-BCD', '1234 BCD'],
    ['1234  -  bcd', '1234 BCD'],
    ['m - 1234 - ab', 'M-1234-AB'],
    ['m--1234', 'M-1234'],
    ['ab  123 cd', 'AB 123 CD'],
    ['wob–zk 295', 'WOB-ZK 295'],
  ])('%j -> %s', (entrada, salida) => {
    expect(normalizarMatricula(entrada)).toBe(salida);
    expect(esMatriculaValida(normalizarMatricula(entrada))).toBe(true);
  });

  it('is idempotent and compares ignoring separators', () => {
    expect(normalizarMatricula('M-1234-AB')).toBe('M-1234-AB');
    expect(claveMatricula('M-1234 AB')).toBe('M1234AB');
  });

  it('rejects empty, symbols and excessive length', () => {
    for (const m of ['', '--', 'A', '12<b>', 'A'.repeat(16)]) expect(esMatriculaValida(normalizarMatricula(m)), m).toBe(false);
  });
});

it('ships 20 distinct default parts', () => {
  expect(new Set(PIEZAS_POR_DEFECTO.map((p) => p.nombre)).size).toBe(20);
});
