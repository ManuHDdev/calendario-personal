import { describe, expect, it } from 'vitest';
import type { Pieza } from '../types';
import {
  formatearCoste, formatearFecha, formatearKm, leerCoste, leerEntero, resumenUltimo, textoAvisos, textoProximo,
  textoRecordatorio, tiempoDesde,
} from './formato';

describe('formato', () => {
  it('formats dates, km and money the Spanish way', () => {
    expect(formatearFecha('2026-03-09')).toBe('9 mar 2026');
    expect([0, 999, 1000, 1234567].map(formatearKm)).toEqual(['0 km', '999 km', '1.000 km', '1.234.567 km']);
    expect([0, 45, 45.5, 1234.56].map(formatearCoste)).toEqual(['0 €', '45 €', '45,50 €', '1.234,56 €']);
  });

  it.each([
    ['2026-12-24', 'hoy'],
    ['2026-12-23', 'ayer'],
    ['2026-11-25', 'hace 29 días'],
    ['2026-11-24', 'hace 1 mes'],
    ['2026-01-25', 'hace 10 meses'],
    ['2025-12-24', 'hace 1 año'],
    ['2024-11-24', 'hace 2 años y 1 mes'],
  ])('%s -> %s', (fecha, texto) => expect(tiempoDesde(fecha, '2026-12-24')).toBe(texto));

  it('counts a full month at month end', () => {
    expect(tiempoDesde('2026-01-31', '2026-02-28')).toBe('hace 1 mes');
    expect(tiempoDesde('2026-01-31', '2026-02-27')).toBe('hace 27 días');
  });

  it('reads whole numbers', () => {
    expect(['', ' ', '123456', '123.456', '1 234 567'].map(leerEntero)).toEqual([null, null, 123456, 123456, 1234567]);
    for (const t of ['12,5', '1.2', 'abc', '-5', '12.34']) expect(leerEntero(t), t).toBeNaN();
  });

  it('reads money', () => {
    expect(['', '45', '45,5', '45.50', '1.234', '1.234,56', '89,90 €'].map(leerCoste)).toEqual([null, 45, 45.5, 45.5, 1234, 1234.56, 89.9]);
    for (const t of ['x', '1,234', '-3', '1.2.3']) expect(leerCoste(t), t).toBeNaN();
  });

  it('summarises a part', () => {
    const p = { ultimoCambio: null } as Pieza;
    expect(resumenUltimo(p, 1, '2026-12-24')).toBe('Sin registros');
    p.ultimoCambio = { id: 1, fecha: '2026-03-12', kilometros: 84_000 };
    expect(resumenUltimo(p, 90_000, '2026-12-24')).toBe('12 mar 2026 · 84.000 km · hace 9 meses (6.000 km)');
    expect(resumenUltimo(p, null, '2026-12-24')).toBe('12 mar 2026 · 84.000 km · hace 9 meses');
  });

  it('describes reminders and notices', () => {
    expect(textoRecordatorio({ intervaloKm: null, intervaloMeses: null })).toBeNull();
    expect(textoRecordatorio({ intervaloKm: 15000, intervaloMeses: 24 })).toBe('Cada 15.000 km o 2 años');
    expect(textoRecordatorio({ intervaloKm: null, intervaloMeses: 6 })).toBe('Cada 6 meses');
    expect(textoProximo({ proximoKm: 99000, proximaFecha: '2027-03-12' })).toBe('a los 99.000 km o el 12 mar 2027');
    expect(textoAvisos({ vencidas: 0, proximas: 0 })).toBeNull();
    expect(textoAvisos({ vencidas: 1, proximas: 2 })).toBe('1 vencida · 2 próximas');
  });
});
