import { z } from 'zod';
import { esFechaValida } from './fechas';
import { esMatriculaValida, normalizarMatricula } from './matricula';
import { CATEGORIAS } from './types';

// Messages are shown as they are in the UI.
const texto = (campo: string, max: number) =>
  z
    .string({ required_error: `${campo}: obligatorio`, invalid_type_error: `${campo}: debe ser texto` })
    .trim()
    .min(1, `${campo}: obligatorio`)
    .max(max, `${campo}: máximo ${max} caracteres`);

/** Optional text: blank means "no value". */
const textoOpcional = (campo: string, max: number) =>
  z
    .string({ invalid_type_error: `${campo}: debe ser texto` })
    .trim()
    .max(max, `${campo}: máximo ${max} caracteres`)
    .nullable()
    .transform((v) => v || null);

const entero = (campo: string, min: number, max: number) =>
  z
    .number({ invalid_type_error: `${campo}: debe ser un número` })
    .int(`${campo}: sin decimales`)
    .min(min, `${campo}: el mínimo es ${min}`)
    .max(max, `${campo}: el máximo es ${max}`)
    .nullable();

const KM_MAX = 5_000_000;
const kilometros = entero('Kilómetros', 0, KM_MAX);

const cocheCampos = {
  nombre: texto('Nombre', 60),
  matricula: texto('Matrícula', 40)
    .transform(normalizarMatricula)
    .refine(esMatriculaValida, 'Matrícula: usa solo letras y números (de 2 a 15 caracteres)'),
  kilometros,
  notas: textoOpcional('Notas', 2000),
};
const piezaCampos = {
  nombre: texto('Nombre', 60),
  categoria: z.enum(CATEGORIAS, { errorMap: () => ({ message: 'Categoría no válida' }) }),
  intervaloKm: entero('Cada (km)', 1, 1_000_000),
  intervaloMeses: entero('Cada (meses)', 1, 600),
};

const objeto = <T extends z.ZodRawShape>(shape: T) =>
  z.object(shape, { required_error: 'Faltan los datos', invalid_type_error: 'Datos no válidos' });
const noVacio = (o: object) => Object.values(o).some((v) => v !== undefined);

export const cocheNuevoSchema = objeto({
  ...cocheCampos,
  kilometros: kilometros.default(null),
  notas: cocheCampos.notas.default(null),
});
export const cochePatchSchema = objeto(cocheCampos).partial().refine(noVacio, 'No hay nada que cambiar');

export const piezaNuevaSchema = objeto({
  ...piezaCampos,
  intervaloKm: piezaCampos.intervaloKm.default(null),
  intervaloMeses: piezaCampos.intervaloMeses.default(null),
});
export const piezaPatchSchema = objeto(piezaCampos).partial().refine(noVacio, 'No hay nada que cambiar');

/** `hoy` is injected: a change cannot be dated in the future. */
export const cambioSchema = (hoy: string) =>
  objeto({
    fecha: z
      .string({ required_error: 'Fecha: obligatoria', invalid_type_error: 'Fecha: no válida' })
      .refine(esFechaValida, 'Fecha: no válida')
      .refine((f) => f <= hoy, 'Fecha: no puede ser futura'),
    kilometros: kilometros.default(null),
    coste: z
      .number({ invalid_type_error: 'Coste: debe ser un número' })
      .min(0, 'Coste: no puede ser negativo')
      .max(9_999_999, 'Coste: demasiado alto')
      .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'Coste: máximo dos decimales')
      .nullable()
      .default(null),
    taller: textoOpcional('Taller', 120).default(null),
    notas: textoOpcional('Notas', 2000).default(null),
  });

export const idSchema = z.object({
  id: z
    .string()
    .regex(/^[1-9]\d{0,9}$/, 'Identificador no válido')
    .transform(Number)
    .refine((n) => n <= 2_147_483_647, 'Identificador no válido'),
});
