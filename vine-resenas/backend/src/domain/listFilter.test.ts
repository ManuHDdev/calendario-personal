import { describe, it, expect } from 'vitest';
import { countByFilter, filterProducts, normalizeFilter } from './listFilter';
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

describe('filterProducts', () => {
  it('excludes publicado by default', () => {
    expect(asins(filterProducts(data, {}))).toEqual(['A', 'B', 'C', 'D']);
  });
  it('returns only publicado when asked', () => {
    expect(asins(filterProducts(data, { estado: 'publicado' }))).toEqual(['E']);
  });
  it('keeps en_espera out of every other view and shows it only under its own filter', () => {
    expect(asins(filterProducts(data, {}))).not.toContain('F');
    expect(asins(filterProducts(data, { filter: 'falta_feedback' }))).not.toContain('F');
    expect(asins(filterProducts(data, { estado: 'publicado' }))).toEqual(['E']);
    expect(asins(filterProducts(data, { filter: 'en_espera' }))).toEqual(['F']);
    expect(asins(filterProducts(data, { filter: 'en_espera', q: 'nada' }))).toEqual([]);
  });
  it('searches title and ASIN case-insensitively', () => {
    expect(asins(filterProducts(data, { q: 'usb' }))).toEqual(['A']);
    expect(asins(filterProducts(data, { q: 'bbbb' }))).toEqual(['B']);
  });
  it('filters missing multimedia / missing feedback / listos / resena_generada', () => {
    expect(asins(filterProducts(data, { filter: 'falta_multimedia' }))).toEqual(['B']);
    expect(asins(filterProducts(data, { filter: 'falta_feedback' }))).toEqual(['B']);
    expect(asins(filterProducts(data, { filter: 'listos' }))).toEqual(['C']);
    expect(asins(filterProducts(data, { filter: 'resena_generada' }))).toEqual(['D']);
  });

  const video = { id: 2, asin: 'X', filename: 'v.mp4', type: 'video' as const, size: 1, created_at: '' };
  const extra = [
    p({ asin: 'GGGGGGGGGG', titulo: 'Solo video', media: [video], feedback: 'ok' }), // video, feedback, no stars
    p({ asin: 'HHHHHHHHHH', titulo: 'Sin multimedia', feedback: 'ok', estrellas: 4 }),
    p({ asin: 'IIIIIIIIII', titulo: 'Sin feedback', media: [photo] }),
  ];
  const all = [...data, ...extra];

  it('a video alone counts as multimedia', () => {
    expect(asins(filterProducts(all, { filter: 'falta_multimedia' }))).toEqual(['B', 'H']);
  });
  it('casi_listos: pendiente with feedback and any media, stars not required', () => {
    expect(asins(filterProducts(all, { filter: 'casi_listos' }))).toEqual(['A', 'G']);
    // excluded: listo / resena_generada / en_espera / publicado even when complete
    expect(asins(filterProducts(all, { filter: 'casi_listos' }))).not.toContain('C');
    expect(asins(filterProducts(all, { filter: 'casi_listos' }))).not.toContain('F');
  });
  it('pendientes: every pendiente product, whatever its feedback or media', () => {
    expect(asins(filterProducts(all, { filter: 'pendientes' }))).toEqual(['A', 'B', 'G', 'H', 'I']);
    expect(asins(filterProducts(all, { filter: 'pendientes', q: 'usb' }))).toEqual(['A']);
    expect(countByFilter(all).pendientes).toBe(5);
  });
  it('overlap: casi_listos with falta_feedback only when stars are missing; never with falta_multimedia', () => {
    const cl = asins(filterProducts(all, { filter: 'casi_listos' }));
    const ff = asins(filterProducts(all, { filter: 'falta_feedback' }));
    const fm = asins(filterProducts(all, { filter: 'falta_multimedia' }));
    expect(cl.filter((a) => ff.includes(a))).toEqual(['G']);
    expect(cl.filter((a) => fm.includes(a))).toEqual([]);
  });
  it('countByFilter equals the length of every tab, with and without search', () => {
    for (const q of [undefined, 'o']) {
      const counts = countByFilter(all, q);
      for (const [filter, n] of Object.entries(counts)) {
        expect(n).toBe(filterProducts(all, { filter: filter as never, q }).length);
      }
    }
    expect(countByFilter(all).todos).toBe(7);
    expect(countByFilter(all).en_espera).toBe(1);
  });
  it('the legacy faltan_fotos value is an alias of falta_multimedia', () => {
    expect(normalizeFilter('faltan_fotos')).toBe('falta_multimedia');
    expect(normalizeFilter('listos')).toBe('listos');
  });
});
