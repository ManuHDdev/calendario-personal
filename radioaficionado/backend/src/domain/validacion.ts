import { z } from 'zod';
import { esFechaValida } from './fechas';
import { PARTES, temaPorId } from './temario';
import { normalizar } from './texto';
import { ESTADOS, MODOS, MOTIVOS, type PreguntaDatos } from './types';

// Messages are shown as they are in the UI.
export const MAX_IMAGEN_KB = 400;
const MAX_IMAGEN = Math.ceil((MAX_IMAGEN_KB * 1024 * 4) / 3) + 100;
const RE_IMAGEN = /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/;

/** PostgreSQL rejects NUL (text) and lone surrogates (jsonb). */
const limpiar = (t: string) =>
  t.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[\ud800-\udfff]/gu, '').trim();

const cadena = (campo: string) =>
  z.string({ required_error: `${campo}: obligatorio`, invalid_type_error: `${campo}: debe ser texto` }).transform(limpiar);
const maximo = (campo: string, max: number) => [(t: string) => t.length <= max, `${campo}: máximo ${max} caracteres`] as const;

const texto = (campo: string, max: number) =>
  cadena(campo).refine((t) => t.length > 0, `${campo}: obligatorio`).refine(...maximo(campo, max));
/** May be blank (drafts). */
const textoLibre = (campo: string, max: number) =>
  cadena(campo).refine(...maximo(campo, max)).nullish().transform((t) => t ?? '');
/** Blank means "no value". */
const textoOpcional = (campo: string, max: number) => textoLibre(campo, max).transform((t) => t || null);

export function esUrlWeb(t: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(t).protocol) && /^https?:\/\//i.test(t);
  } catch {
    return false;
  }
}

const imagenValida = (t: string) =>
  t.startsWith('data:') ? RE_IMAGEN.test(t) : esUrlWeb(t) && /^https:/i.test(t) && t.length <= 2000;

const objeto = <T extends z.ZodRawShape>(shape: T) =>
  z.object(shape, { required_error: 'Faltan los datos', invalid_type_error: 'Datos no válidos' });

/** What a question lacks to be `verificada`. */
export function faltaParaVerificar(p: Pick<PreguntaDatos, 'parte' | 'opciones' | 'explicacion' | 'fuente' | 'referencia'>): string[] {
  const falta: string[] = [];
  if (p.opciones.some((o) => !o)) falta.push('las cuatro opciones escritas');
  // Compared almost literally: "+3 dB" and "-3 dB" are different options.
  else if (new Set(p.opciones.map((o) => o.toLowerCase().replace(/\s+/g, ' '))).size < p.opciones.length) {
    falta.push('cuatro opciones distintas');
  }
  if (!p.explicacion) falta.push('la explicación');
  if (!p.fuente) falta.push('la fuente');
  if (p.parte === 'normativa' && !p.referencia) falta.push('la referencia (norma y artículo)');
  return falta;
}
export const mensajeVerificar = (falta: string[]) => `Para estar verificada le falta: ${falta.join(', ')}`;

export const preguntaSchema = (hoy: string) =>
  objeto({
    clave: textoOpcional('Clave', 80).refine((c) => c === null || /^[\w.:-]+$/.test(c), 'Clave: solo letras sin acento, números y . : _ -'),
    parte: z.enum(PARTES, { errorMap: () => ({ message: 'Parte: usa tecnica o normativa' }) }),
    tema: cadena('Tema'),
    enunciado: texto('Enunciado', 2000).refine((t) => normalizar(t) !== '', 'Enunciado: obligatorio'),
    imagen: cadena('Imagen')
      .nullish()
      .transform((t) => t || null)
      .refine((t) => t === null || t.length <= MAX_IMAGEN, `Imagen: máximo ${MAX_IMAGEN_KB} KB`)
      .refine((t) => t === null || t.length > MAX_IMAGEN || imagenValida(t), 'Imagen: usa una dirección https o un archivo PNG, JPEG, WebP, GIF o SVG'),
    opciones: z
      .array(textoLibre('Opción', 600), { required_error: 'Opciones: obligatorias', invalid_type_error: 'Opciones: deben ser una lista' })
      .length(4, 'Opciones: tienen que ser cuatro'),
    correcta: z
      .number({ required_error: 'Correcta: indica la opción correcta', invalid_type_error: 'Correcta: indica la opción correcta' })
      .int('Correcta: opción no válida')
      .min(0, 'Correcta: opción no válida')
      .max(3, 'Correcta: opción no válida'),
    explicacion: textoLibre('Explicación', 4000),
    fuente: textoLibre('Fuente', 200),
    url: textoOpcional('URL', 1000).refine((u) => u === null || esUrlWeb(u), 'URL: tiene que empezar por http:// o https://'),
    referencia: textoOpcional('Referencia', 500),
    fecha: cadena('Fecha').nullish().transform((f) => f || hoy).refine(esFechaValida, 'Fecha: usa AAAA-MM-DD'),
    estado: z.enum(ESTADOS, { errorMap: () => ({ message: `Estado: usa ${ESTADOS.join(', ')}` }) }).nullish().transform((e) => e ?? 'borrador'),
    nota: textoOpcional('Nota', 2000),
  }).superRefine((p, ctx) => {
    if (temaPorId(p.tema)?.parte !== p.parte) {
      ctx.addIssue({ code: 'custom', path: ['tema'], message: `Tema: "${p.tema.slice(0, 20)}" no es de la parte ${p.parte}` });
    }
    if (!p.opciones[p.correcta]) ctx.addIssue({ code: 'custom', path: ['correcta'], message: 'Correcta: la opción marcada está vacía' });
    if (p.estado === 'verificada') {
      const falta = faltaParaVerificar(p);
      if (falta.length) ctx.addIssue({ code: 'custom', path: ['estado'], message: mensajeVerificar(falta) });
    }
  });

/** Parses one question; the messages are ready to be shown. */
export function validarPregunta(dato: unknown, hoy: string): { pregunta: PreguntaDatos } | { errores: string[] } {
  const r = preguntaSchema(hoy).safeParse(dato);
  if (r.success) return { pregunta: r.data };
  return { errores: [...new Set(r.error.issues.map((i) => i.message))] };
}

const cantidad = z
  .number({ required_error: 'Número de preguntas: obligatorio', invalid_type_error: 'Número de preguntas: no válido' })
  .int('Número de preguntas: sin decimales')
  .min(1, 'Número de preguntas: el mínimo es 1')
  .max(100, 'Número de preguntas: el máximo es 100');

export const nuevoTestSchema = z
  .discriminatedUnion(
    'modo',
    [
      z.object({ modo: z.literal(MODOS[0]) }),
      z.object({ modo: z.literal(MODOS[1]), parte: z.enum(PARTES, { errorMap: () => ({ message: 'Elige una parte' }) }) }),
      z.object({ modo: z.literal(MODOS[2]), temas: z.array(z.string()).min(1, 'Elige al menos un tema').max(50, 'Demasiados temas'), numero: cantidad }),
      z.object({ modo: z.literal(MODOS[3]), numero: cantidad }),
    ],
    { errorMap: (i, ctx) => ({ message: i.code === 'invalid_union_discriminator' ? 'Modo no válido' : ctx.defaultError }) },
  )
  .superRefine((p, ctx) => {
    if (p.modo === 'practica' && p.temas.some((t) => !temaPorId(t))) ctx.addIssue({ code: 'custom', message: 'Tema no válido' });
  });
export type PeticionTest = z.infer<typeof nuevoTestSchema>;

export const respuestaSchema = objeto({
  opcionId: z.number({ required_error: 'Falta la opción', invalid_type_error: 'Opción no válida' }).int().nullable(),
});

export const reporteSchema = objeto({
  motivo: z.enum(MOTIVOS, { errorMap: () => ({ message: 'Elige un motivo' }) }),
  comentario: textoOpcional('Comentario', 1000),
}).refine((r) => r.motivo !== 'otro' || r.comentario, 'Cuenta qué le pasa a la pregunta');

export const cambioEstadoSchema = objeto({
  estado: z.enum(ESTADOS, { errorMap: () => ({ message: 'Estado no válido' }) }),
  /** Omitted: the note stays as it is. */
  nota: textoOpcional('Nota', 2000).optional(),
});

const deUrl = <T extends readonly [string, ...string[]]>(valores: T, mensaje: string) =>
  z.preprocess((v) => v || undefined, z.enum(valores as unknown as [T[number], ...T[number][]], { errorMap: () => ({ message: mensaje }) }).optional());

export const filtroSchema = z.object({
  parte: deUrl(PARTES, 'Parte no válida'),
  tema: z.string().max(10).optional().transform((v) => v || undefined),
  estado: deUrl(ESTADOS, 'Estado no válido'),
  fuente: z.string().max(200).optional().transform((v) => v || undefined),
  texto: z.string().max(200).optional().transform((v) => v?.trim() || undefined),
});
export type Filtro = z.infer<typeof filtroSchema>;

export const paginaSchema = z.object({
  pagina: z.preprocess((v) => (v === undefined ? 1 : Number(v)), z.number({ invalid_type_error: 'Página no válida' }).int().min(1).max(100_000)),
});

export const importarSchema = objeto({
  formato: z.enum(['json', 'csv'], { errorMap: () => ({ message: 'Formato: usa JSON o CSV' }) }),
  contenido: z.string({ required_error: 'Falta el archivo', invalid_type_error: 'Archivo no válido' }),
  incluirContradictorias: z.boolean().optional().default(false),
});

export const idSchema = z
  .string()
  .regex(/^[1-9]\d{0,9}$/, 'Identificador no válido')
  .transform(Number)
  .refine((n) => n <= 2_147_483_647, 'Identificador no válido');
export const parteSchema = z.enum(PARTES, { errorMap: () => ({ message: 'Parte no válida' }) });
