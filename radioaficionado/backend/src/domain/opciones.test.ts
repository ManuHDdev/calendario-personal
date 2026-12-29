import { describe, expect, it } from 'vitest';
import { rngDe } from '../testing/fabrica';
import { ordenOpciones, tipoReferencia } from './opciones';

describe('tipoReferencia', () => {
  it.each([
    'Todas las anteriores', 'todas las anteriores.', 'Todas las anteriores son correctas', 'Todas las respuestas anteriores son correctas',
    'Todas son correctas', 'Todas son ciertas', 'Todas las respuestas son correctas', 'Todas las opciones son válidas',
    'Todas las respuestas son verdaderas.', 'Ninguna de las anteriores', 'Ninguna de las anteriores es correcta', 'Ninguna es correcta',
    'Ninguna de las respuestas es correcta', 'Ninguna de ellas', 'NINGUNA DE LAS OTRAS', 'Ninguna', 'Todos los anteriores', 'Cualquiera de las anteriores',
    'Cualquiera de ellas', 'Son correctas todas', 'Las tres anteriores', 'Las tres son correctas', 'Las tres respuestas son correctas',
    'Todo lo anterior', 'Nada de lo anterior', '«Todas las anteriores»', 'Las anteriores son correctas', 'Ninguna de las opciones anteriores',
    'Todas las otras respuestas son falsas', 'Ninguna de las respuestas anteriores es correcta',
  ])('all/none: %s', (t) => expect(tipoReferencia(t)).toBe('todas_ninguna'));

  it.each([
    'Las dos primeras', 'Las dos primeras son correctas', 'A y B', 'a y b', 'A y B son correctas', 'a) y c)', 'a) y c) son correctas',
    'Las respuestas a) y b)', 'Respuestas A y C', 'La a y la b son correctas', 'La respuesta b) es correcta', 'A, B y C',
    'Ambas respuestas', 'Ambas respuestas son correctas', 'Ambas son correctas', 'Ambas', 'Las dos anteriores', 'Las dos anteriores son correctas',
    'La primera y la tercera son correctas', 'La respuesta anterior', 'Tanto a como b son ciertas', 'Solo a y b', 'Las dos son correctas',
    'Las opciones b y c', 'La segunda respuesta', 'Ni a) ni b)', 'a o b', 'Las dos últimas',
  ])('positional: %s', (t) => expect(tipoReferencia(t)).toBe('posicional'));

  it.each([
    'Antena y balun', 'De clase A y B', 'Una antena a tierra', 'Todas las estaciones de aficionado', 'Ambas bandas laterales', 'A', 'B',
    'La primera zona de Fresnel', '3 dB', 'Las dos bandas laterales y la portadora', 'Autorizaciones a distancia', 'Ninguna potencia superior a 10 W',
    'La respuesta a la llamada', 'Las opciones a distancia', 'La anterior al filtro', 'Emisor y colector', 'Todos los países de la CEPT', 'No', 'Tres', 'Cuatro', 'Dos',
    'Condensador (C) y bobina (L)', 'El primer armónico', 'Todo el espectro', 'Bravo y Delta', 'B y H en cuadratura', 'La reactancia es de carácter capacitivo',
  ])('plain text: %s', (t) => expect(tipoReferencia(t)).toBeNull());
});

describe('ordenOpciones', () => {
  const ordenes = (textos: string[], n = 400) => {
    const rng = rngDe(5);
    return Array.from({ length: n }, () => ordenOpciones(textos, rng));
  };
  const distintos = (o: number[][]) => new Set(o.map((x) => x.join())).size;

  it('shuffles plain options in all 24 ways', () => {
    const o = ordenes(['uno', 'dos', 'tres', 'cuatro'], 1500);
    expect(distintos(o)).toBe(24);
    for (const x of o) expect([...x].sort()).toEqual([0, 1, 2, 3]);
  });
  it('keeps "all of the above" last and shuffles the rest', () => {
    const o = ordenes(['uno', 'dos', 'tres', 'Todas las anteriores']);
    expect(o.every((x) => x[3] === 3)).toBe(true);
    expect(distintos(o)).toBe(6);
  });
  it.each([
    [['uno', 'dos', 'A y B', 'cuatro']],
    [['uno', 'dos', 'tres', 'Las dos primeras']],
    [['uno', 'dos', 'Ninguna de las anteriores', 'cuatro']],
    [['uno', 'dos', 'Ambas son correctas', 'Ninguna es correcta']],
  ])('keeps the whole original order: %j', (textos) => {
    expect(ordenes(textos, 50).every((x) => x.join() === '0,1,2,3')).toBe(true);
  });
});
