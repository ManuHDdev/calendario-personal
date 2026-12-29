import { describe, it, expect } from 'vitest';
import { CONTENIDO_FILTERS, ESTADO_FILTERS, countChips, filterProducts, resolveListQuery } from './listFilter';
import type { ProductWithMedia } from './types';

function p(over: Partial<ProductWithMedia> & { asin: string }): ProductWithMedia {
  return {
    titulo: '',
    descripcion: '',
    feedback: '',
    estrellas: null,
    estado: 'pendiente',
    resena_producto: '',
    resena_resumida: '',
    resena_extendida: '',
    created_at: '',
    updated_at: '',
    media: [],
    ...over,
  };
}
const photo = { id: 1, asin: 'X', filename: 'a.jpg', type: 'photo' as const, size: 1, created_at: '' };

const data = [
  p({ asin: 'AAAAAAAAAA', titulo: 'Cable USB', media: [photo], feedback: 'ok', estrellas: 5 }),
  p({ asin: 'BBBBBBBBBB', titulo: 'Taza' }),
  p({ asin: 'CCCCCCCCCC', titulo: 'Lampara', estado: 'listo', media: [photo], feedback: 'x', estrellas: 3 }),
  p({ asin: 'DDDDDDDDDD', titulo: 'Reloj', estado: 'resena_generada', media: [photo], feedback: 'x', estrellas: 3 }),
  p({ asin: 'EEEEEEEEEE', titulo: 'Viejo', estado: 'publicado' }),
  p({ asin: 'FFFFFFFFFF', titulo: 'Parado', estado: 'en_espera', media: [photo], feedback: 'x', estrellas: 2 }),
];
const asins = (r: ProductWithMedia[]) => r.map((x) => x.asin[0]);

const video = { id: 2, asin: 'X', filename: 'v.mp4', type: 'video' as const, size: 1, created_at: '' };
const all = [
  ...data,
  p({ asin: 'GGGGGGGGGG', titulo: 'Solo video', media: [video], feedback: 'ok' }), // video, feedback, no stars
  p({ asin: 'HHHHHHHHHH', titulo: 'Sin multimedia', feedback: 'ok', estrellas: 4 }),
  p({ asin: 'IIIIIIIIII', titulo: 'Sin feedback', media: [photo] }),
  p({ asin: 'JJJJJJJJJJ', titulo: 'Blanco', media: [photo], feedback: '   ', estrellas: 5 }),
];

describe('filterProducts: estado', () => {
  it('defaults to activos: everything except publicado and en_espera', () => {
    expect(asins(filterProducts(data, {}))).toEqual(['A', 'B', 'C', 'D']);
    expect(asins(filterProducts(data, { estado: 'activos' }))).toEqual(['A', 'B', 'C', 'D']);
  });
  it('selects exactly one state otherwise', () => {
    expect(asins(filterProducts(data, { estado: 'pendiente' }))).toEqual(['A', 'B']);
    expect(asins(filterProducts(data, { estado: 'listo' }))).toEqual(['C']);
    expect(asins(filterProducts(data, { estado: 'resena_generada' }))).toEqual(['D']);
    expect(asins(filterProducts(data, { estado: 'publicado' }))).toEqual(['E']);
    expect(asins(filterProducts(data, { estado: 'en_espera' }))).toEqual(['F']);
  });
});

describe('filterProducts: contenido', () => {
  it('sin_multimedia: neither photos nor video', () => {
    expect(asins(filterProducts(all, { contenido: 'sin_multimedia' }))).toEqual(['B', 'H']);
  });
  it('sin_feedback: blank feedback or no stars', () => {
    expect(asins(filterProducts(all, { contenido: 'sin_feedback' }))).toEqual(['B', 'G', 'I', 'J']);
  });
  it('completo: feedback, stars and at least one media item', () => {
    expect(asins(filterProducts(all, { contenido: 'completo' }))).toEqual(['A', 'C', 'D']);
    expect(asins(filterProducts(all, { estado: 'pendiente', contenido: 'completo' }))).toEqual(['A']);
  });
});

describe('filterProducts: combinations', () => {
  it('crosses contenido with publicado and en_espera too', () => {
    expect(asins(filterProducts(all, { estado: 'publicado', contenido: 'sin_multimedia' }))).toEqual(['E']);
    expect(asins(filterProducts(all, { estado: 'publicado', contenido: 'completo' }))).toEqual([]);
    expect(asins(filterProducts(all, { estado: 'en_espera', contenido: 'completo' }))).toEqual(['F']);
  });
  it('searches title and ASIN case-insensitively within the combination', () => {
    expect(asins(filterProducts(all, { q: 'usb' }))).toEqual(['A']);
    expect(asins(filterProducts(all, { q: 'bbbb' }))).toEqual(['B']);
    expect(asins(filterProducts(all, { q: 'sin', contenido: 'sin_multimedia' }))).toEqual(['H']);
    expect(asins(filterProducts(all, { q: 'viejo' }))).toEqual([]);
    expect(asins(filterProducts(all, { q: 'viejo', estado: 'publicado' }))).toEqual(['E']);
  });
});

describe('countChips', () => {
  it('every chip number equals its list, given the search and the other row', () => {
    for (const q of [undefined, 'o']) {
      for (const estado of ESTADO_FILTERS) {
        for (const contenido of CONTENIDO_FILTERS) {
          const counts = countChips(all, { q, estado, contenido });
          for (const e of ESTADO_FILTERS) {
            expect(counts.estado[e]).toBe(filterProducts(all, { q, estado: e, contenido }).length);
          }
          for (const c of CONTENIDO_FILTERS) {
            expect(counts.contenido[c]).toBe(filterProducts(all, { q, estado, contenido: c }).length);
          }
        }
      }
    }
  });
  it('counts activos with no selection', () => {
    expect(countChips(all).estado).toEqual({
      activos: 8, pendiente: 6, listo: 1, resena_generada: 1, en_espera: 1, publicado: 1,
    });
    expect(countChips(all).contenido).toEqual({ cualquiera: 8, sin_multimedia: 2, sin_feedback: 4, completo: 3 });
  });
});

describe('resolveListQuery', () => {
  it('maps every legacy filter to a combination', () => {
    expect(resolveListQuery({ filter: 'casi_listos', q: 'x' })).toEqual({ q: 'x', estado: 'pendiente', contenido: 'completo' });
    expect(resolveListQuery({ filter: 'faltan_fotos' })).toEqual({ contenido: 'sin_multimedia' });
    expect(resolveListQuery({ filter: 'todos' })).toEqual({});
  });
  it('lets explicit estado and contenido win over the legacy filter', () => {
    expect(resolveListQuery({ filter: 'listos', estado: 'publicado' })).toEqual({ estado: 'publicado' });
  });
});
