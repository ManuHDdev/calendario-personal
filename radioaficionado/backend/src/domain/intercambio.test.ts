import { describe, expect, it } from 'vitest';
import { bancoGenerado, unaPregunta } from '../testing/fabrica';
import { desprotegerCelda, escribirCsv, leerCsv, protegerCelda } from './csv';
import { analizarImportacion, ArchivoNoValido, contarResultados, exportarCsv, exportarJson, MAX_FILAS, type Existente } from './intercambio';
import type { PreguntaDatos } from './types';

const HOY = '2026-12-29';
const importar = (f: 'json' | 'csv', c: string, banco: Existente[] = []) => analizarImportacion(f, c, banco, HOY);
const json = (...preguntas: unknown[]) => JSON.stringify({ version: 1, preguntas });
const existente = (d: PreguntaDatos, id = 7): Existente => ({ id, clave: d.clave, estado: d.estado, enunciado: d.enunciado, opciones: d.opciones, correcta: d.correcta });

const RARA = unaPregunta({
  clave: 'rara-1', tema: 't8', enunciado: '-3 dB; "mitad",\nsegunda línea\tcon tabulador', opciones: ['-3 dB', '+3 dB', '=1+1', "'=cita"],
  correcta: 2, explicacion: '@algo, "entre comillas"', nota: "'-doble", imagen: 'data:image/png;base64,iVBORw0KGgo=', url: 'https://example.com/a?b=1;2',
  estado: 'dudosa', fecha: '2025-02-28',
});

describe('csv', () => {
  it.each([';', ',', '\t'])('reads quotes, line breaks, BOM and CRLF with %j', (d) => {
    const t = `\ufeffa${d}b${d}c\r\n"x${d}""y"""${d}"dos\r\nlíneas"${d}\r\n\r\n1${d}2${d}3`;
    expect(leerCsv(t)).toEqual([
      { linea: 1, celdas: ['a', 'b', 'c'] },
      { linea: 2, celdas: [`x${d}"y"`, 'dos\r\nlíneas', ''] },
      { linea: 5, celdas: ['1', '2', '3'] },
    ]);
  });
  it('rejects quotes that are never closed', () => expect(() => leerCsv('a;b\n"x;y')).toThrow(/comillas sin cerrar.*línea 2/));
  it('neutralises formulas and undoes it exactly', () => {
    for (const t of ['=1+1', '+3 dB', '-3 dB', '@x', '\tx', "'=x", "''-x", "'hola", 'normal', '']) {
      expect(desprotegerCelda(protegerCelda(t)), t).toBe(t);
      expect(protegerCelda(t), t).not.toMatch(/^[=+\-@\t\r]/);
    }
    expect(escribirCsv([['=1+1', '-3 dB']])).toBe("\ufeff'=1+1;'-3 dB\r\n");
  });
});

describe('round trip', () => {
  const datos = [RARA, ...bancoGenerado(2)];
  it.each(['json', 'csv'] as const)('%s keeps every field', async (f) => {
    const r = await importar(f, f === 'csv' ? exportarCsv(datos) : exportarJson(datos));
    expect(contarResultados(r.filas)).toEqual({ total: 39, validas: 39, duplicadas: 0, contradictorias: 0, errores: 0 });
    expect(r.validas).toEqual(datos);
  });
});

describe('row validation', () => {
  const fila = async (extra: object) => (await importar('json', json({ ...unaPregunta(), ...extra }))).filas[0];
  it.each([
    [{ enunciado: ' ' }, /Enunciado: obligatorio/],
    [{ opciones: ['a', 'b', 'c'] }, /tienen que ser cuatro/],
    [{ correcta: 4 }, /Correcta/],
    [{ correcta: undefined }, /Correcta: indica/],
    [{ parte: 'otra' }, /Parte/],
    [{ tema: 'n1' }, /Tema: "n1" no es de la parte tecnica/],
    [{ estado: 'lista' }, /Estado/],
    [{ fecha: '2026-02-30' }, /Fecha/],
    [{ url: 'javascript:alert(1)' }, /URL/],
    [{ imagen: 'http://x.es/a.png' }, /Imagen/],
    [{ imagen: 'data:text/html;base64,AAAA' }, /Imagen/],
    [{ explicacion: '' }, /verificada le falta: la explicación/],
    [{ fuente: null }, /la fuente/],
    [{ opciones: ['Uno', 'uno ', 'c', 'd'] }, /cuatro opciones distintas/],
    [{ tema: 'n1', parte: 'normativa', referencia: '' }, /la referencia/],
  ])('%j', async (extra, mensaje) => {
    const f = await fila(extra);
    expect(f.resultado).toBe('error');
    expect(f.mensajes.join(' ')).toMatch(mensaje);
  });
  it('limits the size of the image', async () => {
    expect((await fila({ imagen: `data:image/png;base64,${'A'.repeat(600_000)}` })).mensajes.join()).toMatch(/máximo 400 KB/);
    expect((await fila({ imagen: `data:image/png;base64,${'A'.repeat(500_000)}` })).resultado).toBe('valida');
  });
  it('a draft can be incomplete and is the default state', async () => {
    const { validas } = await importar('json', json({ parte: 'tecnica', tema: 't2', enunciado: '¿Algo a medias?', opciones: ['a', 'b', '', ''], correcta: 1 }));
    expect(validas[0]).toMatchObject({ estado: 'borrador', fecha: HOY, explicacion: '', clave: null, imagen: null });
  });
  it('removes characters that the database rejects', async () => {
    expect((await importar('json', json({ ...unaPregunta(), explicacion: 'a\u0000b\ud800c' }))).validas[0].explicacion).toBe('abc');
  });
});

describe('csv rows', () => {
  const cabecera = 'parte;tema;enunciado;opcion_a;opcion_b;opcion_c;opcion_d;correcta';
  it('reads letters, says the line and copes with extra columns', async () => {
    const r = await importar('csv', `${cabecera}\nTecnica;T1;¿Uno?;a1;b1;c1;d1;C\ntecnica;t1;¿Dos?;a2;b2;c2;d2;e\ntecnica;t1;¿Tres;y?;a;b;c;d;a;x`);
    expect(r.filas.map((f) => [f.fila, f.resultado])).toEqual([[2, 'valida'], [3, 'error'], [4, 'error']]);
    expect(r.validas[0].correcta).toBe(2);
    expect(r.filas[2].mensajes[0]).toMatch(/entrecomillar/);
  });
  it.each([
    ['csv', ''], ['csv', 'a;b\n1;2'], ['csv', cabecera], ['json', '{'], ['json', '{"version":2,"preguntas":[]}'], ['json', '{"x":1}'], ['json', '[]'], ['json', 'null'],
  ] as const)('unreadable %s file: %j', (f, c) => expect(importar(f, c)).rejects.toThrow(ArchivoNoValido));
});

describe('repeated and contradictory rows', () => {
  const q = unaPregunta({ clave: 'x-1' });
  it('finds them in the bank and in the same file', async () => {
    const igual = { ...q, clave: null, enunciado: 'La unidad de resistencia eléctrica, ¿cuál es?' };
    const diodo = unaPregunta({ enunciado: '¿Qué hace un diodo en un rectificador?', opciones: ['Rectifica', 'Amplifica', 'Oscila', 'Filtra'] });
    const r = await importar('json', json(igual, diodo, diodo), [existente(q)]);
    expect(r.filas.map((f) => [f.resultado, f.similar?.origen, f.similar?.ref])).toEqual([
      ['duplicada', 'banco', 7], ['valida', undefined, undefined], ['duplicada', 'archivo', 2],
    ]);
    expect(r.validas).toHaveLength(1);
  });
  it('an existing key is a duplicate even with another text', async () => {
    const r = await importar('json', json(unaPregunta({ clave: 'x-1', enunciado: 'Otra cosa' })), [existente(q)]);
    expect(r.filas[0]).toMatchObject({ resultado: 'duplicada', mensajes: ['La clave x-1 ya existe'] });
  });
  it('a contradiction is kept apart as doubtful, with a note, and only once', async () => {
    const otra = { ...q, clave: null, correcta: 1, nota: 'mía' };
    const r = await importar('json', json(otra, otra), [existente(q)]);
    expect(r.filas.map((f) => f.resultado)).toEqual(['contradictoria', 'duplicada']);
    expect(r.validas).toEqual([]);
    expect(r.contradictorias).toHaveLength(1);
    expect(r.contradictorias[0]).toMatchObject({ estado: 'dudosa', correcta: 1 });
    expect(r.contradictorias[0].nota).toMatch(/^Contradice a la pregunta #7[\s\S]*mía$/);
  });
});

describe('large files', () => {
  it('lets the server answer other requests while it compares', async () => {
    const datos = bancoGenerado(20); // 380 rows against 380 questions
    let turnos = 0;
    let seguir = true;
    const otraPeticion = () => {
      turnos++;
      if (seguir) setImmediate(otraPeticion);
    };
    setImmediate(otraPeticion);
    const r = await importar('json', json(...datos), datos.map((d, i) => existente(d, i + 1)));
    seguir = false;
    expect(contarResultados(r.filas).duplicadas).toBe(380);
    expect(turnos).toBeGreaterThanOrEqual(30);
  });
  it('has a limit of rows', async () => {
    const vacias = (n: number) => json(...Array.from({ length: n }, () => ({})));
    expect(MAX_FILAS).toBe(2000);
    expect((await importar('json', vacias(MAX_FILAS))).filas).toHaveLength(MAX_FILAS);
    await expect(importar('json', vacias(MAX_FILAS + 1))).rejects.toThrow(/máximo es 2000/);
  });
});
