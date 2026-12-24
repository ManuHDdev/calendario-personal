import { describe, expect, it } from 'vitest';
import { cambioSchema, cocheNuevoSchema, cochePatchSchema, idSchema, piezaNuevaSchema, piezaPatchSchema } from './schemas';

const ok = (r: { success: boolean }) => r.success;

describe('schemas', () => {
  it('car: normalises and defaults', () => {
    expect(cocheNuevoSchema.parse({ nombre: ' Golf ', matricula: '1234bcd', notas: '  ' })).toEqual({
      nombre: 'Golf', matricula: '1234 BCD', kilometros: null, notas: null,
    });
  });

  it('car: rejects bad values with a message for the user', () => {
    expect(ok(cocheNuevoSchema.safeParse(undefined))).toBe(false);
    expect(ok(cocheNuevoSchema.safeParse({ nombre: ' ', matricula: '1234BCD' }))).toBe(false);
    for (const kilometros of [-1, 1.5, '10', 5_000_001]) {
      expect(ok(cocheNuevoSchema.safeParse({ nombre: 'A', matricula: '1234BCD', kilometros })), String(kilometros)).toBe(false);
    }
    const r = cocheNuevoSchema.safeParse({ nombre: 'A' });
    expect(r.success ? '' : r.error.issues[0].message).toBe('Matrícula: obligatorio');
  });

  it('patch: only the given fields, null clears, empty is an error', () => {
    expect(cochePatchSchema.parse({ kilometros: null })).toEqual({ kilometros: null });
    expect(ok(cochePatchSchema.safeParse({}))).toBe(false);
    expect(ok(cochePatchSchema.safeParse({ activo: false }))).toBe(false);
    expect(piezaPatchSchema.parse({ intervaloKm: null })).toEqual({ intervaloKm: null });
  });

  it('part: category and intervals', () => {
    expect(piezaNuevaSchema.parse({ nombre: 'Embrague', categoria: 'motor' })).toMatchObject({ intervaloKm: null, intervaloMeses: null });
    expect(ok(piezaNuevaSchema.safeParse({ nombre: 'X', categoria: 'chasis' }))).toBe(false);
    expect(ok(piezaNuevaSchema.safeParse({ nombre: 'X', categoria: 'motor', intervaloKm: 0 }))).toBe(false);
  });

  it('change: dates and cost', () => {
    const s = cambioSchema('2026-12-24');
    expect(ok(s.safeParse({ fecha: '2026-12-24', coste: 19.99 }))).toBe(true);
    expect(ok(s.safeParse({ fecha: '2026-12-24', coste: 1234567.89 }))).toBe(true);
    for (const x of [{}, { fecha: '2026-12-25' }, { fecha: '2026-02-30' }, { fecha: '2026-01-01', coste: 1.999 }, { fecha: '2026-01-01', coste: -1 }]) {
      expect(ok(s.safeParse(x)), JSON.stringify(x)).toBe(false);
    }
  });

  it('id: positive 32-bit integer', () => {
    expect(idSchema.parse({ id: '12' }).id).toBe(12);
    for (const id of ['0', '-1', 'abc', '1.5', '2147483648', '1e3']) expect(ok(idSchema.safeParse({ id })), id).toBe(false);
  });
});
