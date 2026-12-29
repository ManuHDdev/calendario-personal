import { desprotegerCelda, escribirCsv, leerCsv } from './csv';
import { IndiceDuplicadas, type Coincidencia } from './duplicadas';
import type { Estado, Pregunta, PreguntaDatos } from './types';
import { validarPregunta } from './validacion';

export type Formato = 'json' | 'csv';
export const MAX_FILAS = 2000;
/** Comparing is heavy work: every few rows the server gets a chance to answer other requests. */
const FILAS_SEGUIDAS = 20;
const respiro = () => new Promise<void>((ok) => setImmediate(ok));

const COLUMNAS = [
  'clave', 'parte', 'tema', 'enunciado', 'imagen', 'opcion_a', 'opcion_b', 'opcion_c', 'opcion_d', 'correcta',
  'explicacion', 'fuente', 'url', 'referencia', 'fecha', 'estado', 'nota',
] as const;
const OBLIGATORIAS = ['parte', 'tema', 'enunciado', 'opcion_a', 'opcion_b', 'opcion_c', 'opcion_d', 'correcta'] as const;
const LETRAS = 'abcd';

/** The file as a whole cannot be read (as opposed to one bad row). */
export class ArchivoNoValido extends Error {}

export function aDatos(p: Pregunta): PreguntaDatos {
  const { id: _id, opciones, correctaId, ...resto } = p;
  return { ...resto, opciones: opciones.map((o) => o.texto), correcta: opciones.findIndex((o) => o.id === correctaId) };
}

export const exportarJson = (preguntas: readonly PreguntaDatos[]) =>
  `${JSON.stringify(
    {
      version: 1,
      preguntas: preguntas.map((p) => ({
        clave: p.clave, parte: p.parte, tema: p.tema, enunciado: p.enunciado, imagen: p.imagen, opciones: p.opciones,
        correcta: p.correcta, explicacion: p.explicacion, fuente: p.fuente, url: p.url, referencia: p.referencia,
        fecha: p.fecha, estado: p.estado, nota: p.nota,
      })),
    },
    null,
    2,
  )}\n`;

export const exportarCsv = (preguntas: readonly PreguntaDatos[]) =>
  escribirCsv([
    COLUMNAS,
    ...preguntas.map((p) =>
      [p.clave, p.parte, p.tema, p.enunciado, p.imagen, ...p.opciones, LETRAS[p.correcta], p.explicacion, p.fuente, p.url,
        p.referencia, p.fecha, p.estado, p.nota].map((v) => v ?? ''),
    ),
  ]);

interface FilaCruda {
  /** Line in a CSV, position (from 1) in a JSON. */
  fila: number;
  dato: unknown;
  error?: string;
}

function leerFilasCsv(contenido: string): FilaCruda[] {
  let filas;
  try {
    filas = leerCsv(contenido);
  } catch (e) {
    throw new ArchivoNoValido((e as Error).message);
  }
  if (filas.length === 0) throw new ArchivoNoValido('El archivo está vacío');
  const cabecera = filas[0].celdas.map((c) => c.trim().toLowerCase());
  const faltan = OBLIGATORIAS.filter((c) => !cabecera.includes(c));
  if (faltan.length) throw new ArchivoNoValido(`Faltan columnas en la primera fila: ${faltan.join(', ')}`);
  return filas.slice(1).map(({ linea, celdas }) => {
    if (celdas.length > cabecera.length) {
      return { fila: linea, dato: null, error: `Tiene ${celdas.length} columnas y la cabecera ${cabecera.length}: ¿falta entrecomillar un campo?` };
    }
    const v = (col: (typeof COLUMNAS)[number]) => {
      const i = cabecera.indexOf(col);
      return i < 0 ? '' : desprotegerCelda(celdas[i] ?? '');
    };
    const letra = v('correcta').trim().toLowerCase().replace(/\)$/, '');
    return {
      fila: linea,
      dato: {
        ...Object.fromEntries(COLUMNAS.filter((c) => !c.startsWith('opcion_') && c !== 'correcta').map((c) => [c, v(c)])),
        parte: v('parte').trim().toLowerCase(),
        tema: v('tema').trim().toLowerCase(),
        estado: v('estado').trim().toLowerCase() || null,
        opciones: [v('opcion_a'), v('opcion_b'), v('opcion_c'), v('opcion_d')],
        correcta: letra.length === 1 && LETRAS.includes(letra) ? LETRAS.indexOf(letra) : undefined,
      },
    };
  });
}

function leerFilasJson(contenido: string): FilaCruda[] {
  let datos: unknown;
  try {
    datos = JSON.parse(contenido.replace(/^\ufeff/, ''));
  } catch {
    throw new ArchivoNoValido('El archivo no es un JSON válido');
  }
  const obj = datos as { version?: unknown; preguntas?: unknown } | null;
  if (!Array.isArray(datos) && obj?.version !== undefined && obj.version !== 1) {
    throw new ArchivoNoValido('Versión del archivo no compatible: se esperaba la 1');
  }
  const lista = Array.isArray(datos) ? datos : obj?.preguntas;
  if (!Array.isArray(lista)) throw new ArchivoNoValido('El JSON no tiene la lista "preguntas"');
  return lista.map((dato, i) => ({ fila: i + 1, dato }));
}

/** A question already in the bank, as needed to compare. */
export interface Existente {
  id: number;
  clave: string | null;
  estado: Estado;
  enunciado: string;
  opciones: string[];
  correcta: number;
}

export interface Similar {
  origen: 'banco' | 'archivo';
  /** Question id (banco) or row (archivo). */
  ref: number;
  clave: string | null;
  estado: Estado;
  enunciado: string;
  /** 0..1 */
  similitud: number;
}

export interface FilaImportada {
  fila: number;
  resultado: 'valida' | 'duplicada' | 'contradictoria' | 'error';
  parte: string | null;
  tema: string | null;
  enunciado: string;
  estado: Estado | null;
  mensajes: string[];
  similar: Similar | null;
}

export const aSimilar = ({ item, similitud }: Coincidencia<Omit<Similar, 'similitud'>>): Similar => ({ ...item, similitud });

export async function indiceDe(banco: readonly Existente[]) {
  const indice = new IndiceDuplicadas<Omit<Similar, 'similitud'>>();
  for (const [i, p] of banco.entries()) {
    if (i % FILAS_SEGUIDAS === 0) await respiro();
    indice.anadir(p, { origen: 'banco', ref: p.id, clave: p.clave, estado: p.estado, enunciado: p.enunciado });
  }
  return indice;
}

/**
 * Reads and classifies every row without writing anything. `preguntas` holds what can be inserted: the valid
 * rows and, apart, the contradictory ones turned into `dudosa`.
 */
export async function analizarImportacion(formato: Formato, contenido: string, banco: readonly Existente[], hoy: string) {
  const crudas = formato === 'csv' ? leerFilasCsv(contenido) : leerFilasJson(contenido);
  if (crudas.length === 0) throw new ArchivoNoValido('El archivo no tiene preguntas');
  if (crudas.length > MAX_FILAS) throw new ArchivoNoValido(`Demasiadas preguntas: el máximo es ${MAX_FILAS} por archivo`);

  const indice = await indiceDe(banco);
  const claves = new Map<string, Omit<Similar, 'similitud'>>();
  for (const p of banco) {
    if (p.clave) claves.set(p.clave, { origen: 'banco', ref: p.id, clave: p.clave, estado: p.estado, enunciado: p.enunciado });
  }

  const filas: FilaImportada[] = [];
  const validas: PreguntaDatos[] = [];
  const contradictorias: PreguntaDatos[] = [];

  for (const [i, { fila, dato, error }] of crudas.entries()) {
    if (i % FILAS_SEGUIDAS === 0) await respiro();
    const r = error ? { errores: [error] } : validarPregunta(dato, hoy);
    if ('errores' in r) {
      const d = (dato ?? {}) as Record<string, unknown>;
      const breve = (v: unknown) => (typeof v === 'string' ? v.slice(0, 200) : null);
      filas.push({
        fila, resultado: 'error', parte: breve(d.parte), tema: breve(d.tema), enunciado: breve(d.enunciado) ?? '',
        estado: null, mensajes: r.errores, similar: null,
      });
      continue;
    }
    const p = r.pregunta;
    const base = { fila, parte: p.parte, tema: p.tema, enunciado: p.enunciado, estado: p.estado };
    const conClave = p.clave ? claves.get(p.clave) : undefined;
    if (conClave) {
      filas.push({ ...base, resultado: 'duplicada', mensajes: [`La clave ${p.clave} ya existe`], similar: { ...conClave, similitud: 1 } });
      continue;
    }
    const mejor = indice.buscar(p)[0];
    const yo = { origen: 'archivo', ref: fila, clave: p.clave, estado: p.estado, enunciado: p.enunciado } as const;
    if (mejor?.tipo === 'duplicada') {
      filas.push({ ...base, resultado: 'duplicada', mensajes: ['Ya existe una pregunta muy parecida'], similar: aSimilar(mejor) });
      continue;
    }
    if (mejor) {
      const donde = mejor.item.origen === 'banco' ? `la pregunta #${mejor.item.ref}` : `la fila ${mejor.item.ref} del mismo archivo`;
      const aviso = `Contradice a ${donde}: misma pregunta con otra respuesta correcta`;
      const nota = [`${aviso} ("${mejor.item.enunciado.slice(0, 120)}")`, p.nota].filter(Boolean).join('\n').slice(0, 2000);
      filas.push({ ...base, resultado: 'contradictoria', mensajes: [aviso], similar: aSimilar(mejor) });
      contradictorias.push({ ...p, estado: 'dudosa', nota });
    } else {
      filas.push({ ...base, resultado: 'valida', mensajes: [], similar: null });
      validas.push(p);
    }
    indice.anadir(p, yo);
    if (p.clave) claves.set(p.clave, yo);
  }
  return { filas, validas, contradictorias };
}

export function contarResultados(filas: readonly FilaImportada[]) {
  const n = (r: FilaImportada['resultado']) => filas.filter((f) => f.resultado === r).length;
  return { total: filas.length, validas: n('valida'), duplicadas: n('duplicada'), contradictorias: n('contradictoria'), errores: n('error') };
}
