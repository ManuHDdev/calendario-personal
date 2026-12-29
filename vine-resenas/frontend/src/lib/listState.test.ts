import { beforeEach, describe, expect, it } from 'vitest';
import { archiveTarget, parseSelection, safeFrom, saveScroll, takeScroll, withSelection } from './listState';

const parse = (query: string) => parseSelection(new URLSearchParams(query));

describe('parseSelection', () => {
  it('defaults to activos / cualquiera and ignores unknown values', () => {
    expect(parse('')).toEqual({ estado: 'activos', contenido: 'cualquiera' });
    expect(parse('estado=nope&contenido=nope&filtro=basura')).toEqual({ estado: 'activos', contenido: 'cualquiera' });
    expect(parse('filtro=constructor')).toEqual({ estado: 'activos', contenido: 'cualquiera' });
  });
  it('reads both rows', () => {
    expect(parse('estado=publicado&contenido=sin_feedback')).toEqual({ estado: 'publicado', contenido: 'sin_feedback' });
  });
  it.each([
    ['todos', 'activos', 'cualquiera'],
    ['pendientes', 'pendiente', 'cualquiera'],
    ['falta_multimedia', 'activos', 'sin_multimedia'],
    ['faltan_fotos', 'activos', 'sin_multimedia'],
    ['falta_feedback', 'activos', 'sin_feedback'],
    ['casi_listos', 'pendiente', 'completo'],
    ['listos', 'listo', 'cualquiera'],
    ['resena_generada', 'resena_generada', 'cualquiera'],
    ['en_espera', 'en_espera', 'cualquiera'],
  ])('maps the old ?filtro=%s bookmark', (filtro, estado, contenido) => {
    expect(parse(`filtro=${filtro}`)).toEqual({ estado, contenido });
  });
});

describe('withSelection', () => {
  it('sets both rows, keeps the search and keeps defaults out of the URL', () => {
    const p = new URLSearchParams('q=cable&filtro=listos');
    expect(withSelection(p, { estado: 'listo', contenido: 'completo' }).toString()).toBe('q=cable&estado=listo&contenido=completo');
    const back = new URLSearchParams('estado=listo&contenido=completo&q=cable');
    expect(withSelection(back, { estado: 'activos', contenido: 'cualquiera' }).toString()).toBe('q=cable');
    expect(p.toString()).toBe('q=cable&filtro=listos');
  });
});

describe('archiveTarget', () => {
  it('turns the old /publicados URL into the Publicado state, keeping the search', () => {
    expect(archiveTarget('')).toBe('/?estado=publicado');
    expect(archiveTarget('?q=cable')).toBe('/?q=cable&estado=publicado');
  });
});

describe('safeFrom', () => {
  it('only accepts in-app absolute paths', () => {
    expect(safeFrom('/?estado=listo')).toBe('/?estado=listo');
    expect(safeFrom('//evil.com')).toBeNull();
    expect(safeFrom('https://evil.com')).toBeNull();
    expect(safeFrom(undefined)).toBeNull();
  });
});

describe('scroll memory', () => {
  beforeEach(() => sessionStorage.clear());
  it('returns the position once and only for the same list URL', () => {
    saveScroll('/?estado=listo', 420);
    expect(takeScroll('/')).toBeNull();
    saveScroll('/?estado=listo', 420);
    expect(takeScroll('/?estado=listo')).toBe(420);
    expect(takeScroll('/?estado=listo')).toBeNull();
  });
});
